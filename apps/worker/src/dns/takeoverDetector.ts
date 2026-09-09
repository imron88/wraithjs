import { loadTakeoverFingerprints, matchTakeover } from "@wraithjs/rules";

export interface TakeoverResult {
  vulnerable: boolean;
  subdomain: string;
  cname: string;
  service: string;
  severity: string;
  statusCode?: number;
  matchedSignature?: string;
  responseSnippet?: string;
  documentation?: string;
}

/**
 * Evaluates whether a host's CNAME record points to an unclaimed third-party cloud service.
 * Hard Gate Rule #24: Strictly detection-only. WraithJS never claims or registers any resource.
 */
export async function checkSubdomainTakeover(
  subdomain: string,
  cname: string,
  options: {
    protocol?: string;
    port?: number;
    timeoutMs?: number;
    rulesDir?: string;
    directProbeUrl?: string; // For testing against local fixtures
  } = {}
): Promise<TakeoverResult | null> {
  if (!cname || !subdomain) return null;

  const fingerprints = loadTakeoverFingerprints(options.rulesDir);
  const cleanCname = cname.toLowerCase();

  // Check if CNAME points to any recognized third-party service pattern
  const candidateFp = fingerprints.find((fp) =>
    fp.cnamePatterns.some((pat) => cleanCname.includes(pat.toLowerCase()))
  );

  if (!candidateFp) {
    return null;
  }

  const timeout = options.timeoutMs ?? 5000;
  const protocol = options.protocol || "https";
  const port = options.port;
  const portSuffix = port && port !== 80 && port !== 443 ? `:${port}` : "";

  const probeUrls = options.directProbeUrl
    ? [options.directProbeUrl]
    : [
        `${protocol}://${subdomain}${portSuffix}/`,
        `${protocol === "https" ? "http" : "https"}://${subdomain}${portSuffix}/`,
      ];

  for (const url of probeUrls) {
    try {
      const res = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(timeout),
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 WraithJS/2.0",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      const text = await res.text().catch(() => "");
      const matched = matchTakeover(cname, text, res.status, options.rulesDir);

      if (matched) {
        // Truncate response snippet for evidence
        const snippet = text.trim().slice(0, 500);
        return {
          vulnerable: true,
          subdomain,
          cname,
          service: matched.service,
          severity: matched.severity || "critical",
          statusCode: res.status,
          matchedSignature: candidateFp.responseSignatures.find((s) => text.includes(s)),
          responseSnippet: snippet,
          documentation: matched.documentation,
        };
      }
    } catch {
      // Try next protocol
    }
  }

  return {
    vulnerable: false,
    subdomain,
    cname,
    service: candidateFp.service,
    severity: candidateFp.severity,
  };
}
