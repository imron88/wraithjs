/**
 * Dependency Confusion detection module.
 * Checks whether a given npm package name exists on the public npm registry.
 * A private/internal package that doesn't exist publicly is flagged as vulnerable
 * (an attacker could register it on npm and hijack installs).
 *
 * Detection-only — no code is downloaded or executed (Rule #2).
 */

export interface DepCheckResult {
  packageName: string;
  existsOnPublicRegistry: boolean;
  isVulnerable: boolean;
  details: string;
}

/**
 * Check a single package name against the public npm registry.
 */
export async function checkDependencyConfusion(
  packageName: string
): Promise<DepCheckResult> {
  const trimmed = packageName.trim();

  if (!trimmed) {
    return {
      packageName: trimmed,
      existsOnPublicRegistry: false,
      isVulnerable: false,
      details: "Empty package name provided",
    };
  }

  // Validate package name format (basic check)
  if (!/^(@[a-z0-9\-~][a-z0-9\-._~]*\/)?[a-z0-9\-~][a-z0-9\-._~]*$/i.test(trimmed)) {
    return {
      packageName: trimmed,
      existsOnPublicRegistry: false,
      isVulnerable: false,
      details: "Invalid npm package name format",
    };
  }

  try {
    // Only fetch metadata — no tarball download (Rule #2: detection only)
    const encodedName = encodeURIComponent(trimmed).replace("%40", "@").replace("%2f", "/").replace("%2F", "/");
    const res = await fetch(`https://registry.npmjs.org/${encodedName}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status === 200) {
      return {
        packageName: trimmed,
        existsOnPublicRegistry: true,
        isVulnerable: false,
        details: `Package "${trimmed}" exists on the public npm registry. No dependency confusion risk.`,
      };
    }

    if (res.status === 404) {
      return {
        packageName: trimmed,
        existsOnPublicRegistry: false,
        isVulnerable: true,
        details: `Package "${trimmed}" does NOT exist on the public npm registry. If this is an internal/private package, an attacker could register it on npm to hijack installations (Dependency Confusion attack).`,
      };
    }

    return {
      packageName: trimmed,
      existsOnPublicRegistry: false,
      isVulnerable: false,
      details: `Unexpected registry response (HTTP ${res.status}) for "${trimmed}". Unable to determine status.`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      packageName: trimmed,
      existsOnPublicRegistry: false,
      isVulnerable: false,
      details: `Failed to query npm registry for "${trimmed}": ${message}`,
    };
  }
}

/**
 * Check multiple package names in parallel (with concurrency limit).
 */
export async function checkDependencyConfusionBatch(
  packageNames: string[],
  concurrency = 5
): Promise<DepCheckResult[]> {
  const results: DepCheckResult[] = [];
  const queue = [...packageNames];

  async function worker() {
    while (queue.length > 0) {
      const name = queue.shift()!;
      const result = await checkDependencyConfusion(name);
      results.push(result);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, () => worker());
  await Promise.all(workers);

  return results;
}
