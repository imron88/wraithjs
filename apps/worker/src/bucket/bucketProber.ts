import {
  CloudStorageProvider,
  DiscoveredBucket,
  generateBucketPermutations,
  extractSampleObjectNames,
} from "@wraithjs/shared";

export interface ProbeBucketOptions {
  timeoutMs?: number;
  mockBaseUrls?: Partial<Record<CloudStorageProvider, string>>;
}

/**
 * Validates that only read-only HTTP methods are ever used.
 * Hard Gate Rule #23: Strictly read-only detection. Never send PUT, POST, DELETE, or mutation requests.
 */
function assertReadOnlyMethod(method: string) {
  const upper = method.toUpperCase();
  if (upper !== "GET" && upper !== "HEAD") {
    throw new Error(
      `[SECURITY VIOLATION] Rule #23 Violation: Mutation HTTP method '${method}' is strictly prohibited in cloud storage discovery.`
    );
  }
}

/**
 * Builds the canonical public URL for a given bucket and cloud provider.
 */
export function getBucketPublicUrl(
  bucketName: string,
  provider: CloudStorageProvider,
  mockBaseUrls?: Partial<Record<CloudStorageProvider, string>>
): string {
  if (mockBaseUrls && mockBaseUrls[provider]) {
    const base = mockBaseUrls[provider]!.replace(/\/+$/, "");
    return `${base}/${bucketName}`;
  }

  switch (provider) {
    case "s3":
      return `https://${bucketName}.s3.amazonaws.com/`;
    case "gcs":
      return `https://storage.googleapis.com/${bucketName}/`;
    case "azure":
      return `https://${bucketName}.blob.core.windows.net/$root?restype=container&comp=list`;
    default:
      return `https://${bucketName}.s3.amazonaws.com/`;
  }
}

/**
 * Checks whether a bucket is publicly readable or listable.
 * Conforms to Hard Gate Rule #23: Strictly read-only GET/HEAD request.
 */
export async function probeBucket(
  bucketName: string,
  provider: CloudStorageProvider,
  options: ProbeBucketOptions = {}
): Promise<DiscoveredBucket | null> {
  const url = getBucketPublicUrl(bucketName, provider, options.mockBaseUrls);
  const timeoutMs = options.timeoutMs ?? 3500;
  const method = "GET";

  assertReadOnlyMethod(method);

  try {
    const res = await fetch(url, {
      method,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 WraithJS/2.0",
        Accept: "application/xml,text/xml,*/*",
      },
    });

    const statusCode = res.status;

    // A bucket is publicly listable if status is 200 and returns object listing XML
    if (statusCode === 200) {
      const body = await res.text().catch(() => "");
      const isS3Listable = body.includes("<ListBucketResult") || body.includes("<ListAllMyBucketsResult");
      const isAzureListable = body.includes("<EnumerationResults");
      const isListable = isS3Listable || isAzureListable || body.includes("<Contents>");

      if (isListable) {
        const sampleObjects = extractSampleObjectNames(body, 5);
        return {
          bucketName,
          provider,
          url,
          listable: true,
          readable: true,
          statusCode,
          sampleObjects,
          rawResponseSnippet: body.slice(0, 500),
        };
      }
    }

    // Status 403: Bucket exists but is private/protected
    // Status 404: Bucket does not exist
    return null;
  } catch {
    // Network timeout or unreachable -> not exposed
    return null;
  }
}

/**
 * Discovers exposed cloud storage buckets for a given target domain or organization.
 * Generates bounded permutations and checks S3, GCS, and Azure Blob endpoints.
 */
export async function discoverTargetBuckets(
  domainOrOrg: string,
  options: ProbeBucketOptions & {
    maxPermutations?: number;
    providers?: CloudStorageProvider[];
    onProgress?: (msg: string) => Promise<void>;
  } = {}
): Promise<DiscoveredBucket[]> {
  const permutations = generateBucketPermutations(
    domainOrOrg,
    options.maxPermutations ?? 20
  );
  const providers: CloudStorageProvider[] = options.providers || ["s3", "gcs", "azure"];
  const exposedBuckets: DiscoveredBucket[] = [];

  const CONCURRENCY = 6;
  for (let i = 0; i < permutations.length; i += CONCURRENCY) {
    const batch = permutations.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.flatMap((bucketName) =>
        providers.map(async (provider) => {
          const discovered = await probeBucket(bucketName, provider, options);
          if (discovered && discovered.listable) {
            exposedBuckets.push(discovered);
            if (options.onProgress) {
              await options.onProgress(
                `[CRITICAL] Discovered publicly listable ${provider.toUpperCase()} bucket: ${discovered.bucketName} (${discovered.url})`
              );
            }
          }
        })
      )
    );
  }

  return exposedBuckets;
}
