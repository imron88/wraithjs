export type CloudStorageProvider = "s3" | "gcs" | "azure";

export interface DiscoveredBucket {
  bucketName: string;
  provider: CloudStorageProvider;
  url: string;
  listable: boolean;
  readable: boolean;
  statusCode: number;
  sampleObjects: string[];
  rawResponseSnippet?: string;
}

export const COMMON_BUCKET_KEYWORDS = [
  "assets",
  "backup",
  "backups",
  "data",
  "dev",
  "staging",
  "prod",
  "production",
  "public",
  "static",
  "logs",
  "media",
  "internal",
  "archive",
  "files",
  "storage",
  "temp",
  "test",
];

/**
 * Extracts a clean organization or root brand label from a domain or target string.
 * e.g. "example.com" -> "example", "api.sub.acme-corp.co.uk" -> "acme-corp"
 */
export function extractOrgBaseName(domainOrTarget: string): string {
  const clean = domainOrTarget
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    ?.split(":")[0] || "";

  // Split domain into segments
  const parts = clean.split(".").filter(Boolean);
  if (parts.length === 0) return "target";
  if (parts.length === 1) return parts[0]!;

  // Ignore common TLDs and second-level domains (e.g., .co.uk, .com.au, .com, .org, .io, .net)
  const knownTlds = new Set([
    "com", "org", "net", "edu", "gov", "mil", "int", "io", "co", "ai", "app",
    "dev", "uk", "de", "ca", "au", "fr", "jp", "cn", "in", "local", "test",
  ]);

  let idx = parts.length - 1;
  while (idx >= 0 && knownTlds.has(parts[idx]!)) {
    idx--;
  }

  if (idx >= 0 && parts[idx]) {
    return parts[idx]!;
  }

  return parts[0]!;
}

/**
 * Generates a bounded, deterministic set of plausible cloud bucket names for an organization.
 */
export function generateBucketPermutations(
  domainOrOrg: string,
  maxPermutations = 36
): string[] {
  const base = extractOrgBaseName(domainOrOrg);
  const permutations = new Set<string>();

  // 1. Exact base name
  permutations.add(base);

  // 2. High-value keyword combinations
  for (const keyword of COMMON_BUCKET_KEYWORDS) {
    if (permutations.size >= maxPermutations) break;
    permutations.add(`${base}-${keyword}`);
    if (permutations.size >= maxPermutations) break;
    permutations.add(`${base}.${keyword}`);
    if (permutations.size >= maxPermutations) break;
    permutations.add(`${keyword}-${base}`);
  }

  return Array.from(permutations).slice(0, maxPermutations);
}

/**
 * Parses XML/HTML object listings from standard S3 / GCS / Azure responses to extract sample keys.
 */
export function extractSampleObjectNames(responseBody: string, maxSamples = 5): string[] {
  const samples: string[] = [];

  // AWS S3 and GCS standard XML format: <Key>path/to/file.png</Key>
  const s3KeyRegex = /<Key>([^<]+)<\/Key>/gi;
  let match: RegExpExecArray | null;
  while ((match = s3KeyRegex.exec(responseBody)) !== null) {
    const key = match[1]?.trim();
    if (key && !samples.includes(key)) {
      samples.push(key);
      if (samples.length >= maxSamples) return samples;
    }
  }

  // Azure Blob XML format: <Blob><Name>file.ext</Name>...</Blob>
  const azureNameRegex = /<Name>([^<]+)<\/Name>/gi;
  while ((match = azureNameRegex.exec(responseBody)) !== null) {
    const name = match[1]?.trim();
    if (name && !samples.includes(name)) {
      samples.push(name);
      if (samples.length >= maxSamples) return samples;
    }
  }

  return samples;
}
