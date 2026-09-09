import { computeShodanFaviconHash, getShodanFaviconDork } from "@wraithjs/shared";
import { lookupFaviconFingerprint, FaviconFingerprint } from "@wraithjs/rules";

export interface HostFaviconResult {
  hostname: string;
  port: number;
  protocol: string;
  hash: number | null;
  path: string | null;
  matchedSoftware?: FaviconFingerprint | null;
}

export interface FaviconCluster {
  hash: number;
  dork: string;
  matchedSoftware: FaviconFingerprint | null;
  hosts: string[];
}

/**
 * Probes a host for /favicon.ico and computes its Shodan-compatible mmh3 hash.
 */
export async function probeHostFavicon(
  host: { hostname: string; port: number; protocol: string },
  timeoutMs: number = 4000
): Promise<HostFaviconResult> {
  const hostForUrl =
    host.hostname.includes(":") && !host.hostname.startsWith("[")
      ? `[${host.hostname}]`
      : host.hostname;

  const url = `${host.protocol}://${hostForUrl}:${host.port}/favicon.ico`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 WraithJS/2.0 (Favicon Scanner)" },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      return {
        hostname: host.hostname,
        port: host.port,
        protocol: host.protocol,
        hash: null,
        path: null,
      };
    }

    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    // Filter out empty responses or HTML error pages returning 200 OK
    if (buffer.length < 4) {
      return {
        hostname: host.hostname,
        port: host.port,
        protocol: host.protocol,
        hash: null,
        path: null,
      };
    }

    const preview = buffer.slice(0, 64).toString("utf8").toLowerCase();
    if (preview.includes("<!doctype") || preview.includes("<html") || preview.includes("<head")) {
      return {
        hostname: host.hostname,
        port: host.port,
        protocol: host.protocol,
        hash: null,
        path: null,
      };
    }

    const hash = computeShodanFaviconHash(buffer);
    const matchedSoftware = lookupFaviconFingerprint(hash);

    return {
      hostname: host.hostname,
      port: host.port,
      protocol: host.protocol,
      hash,
      path: "/favicon.ico",
      matchedSoftware,
    };
  } catch {
    return {
      hostname: host.hostname,
      port: host.port,
      protocol: host.protocol,
      hash: null,
      path: null,
    };
  }
}

/**
 * Clusters discovered hosts by favicon mmh3 hash.
 * Generates an AssetCluster when 2+ hosts share the same icon, or when a host matches a recognized panel.
 */
export function clusterHostsByFavicon(results: HostFaviconResult[]): FaviconCluster[] {
  const map = new Map<number, { hosts: string[]; matched: FaviconFingerprint | null }>();

  for (const res of results) {
    if (res.hash === null) continue;
    const hostKey =
      res.port === 80 || res.port === 443 ? res.hostname : `${res.hostname}:${res.port}`;

    const existing = map.get(res.hash);
    if (existing) {
      if (!existing.hosts.includes(hostKey)) {
        existing.hosts.push(hostKey);
      }
    } else {
      map.set(res.hash, {
        hosts: [hostKey],
        matched: res.matchedSoftware || null,
      });
    }
  }

  const clusters: FaviconCluster[] = [];
  for (const [hash, entry] of map.entries()) {
    if (entry.hosts.length >= 2 || entry.matched !== null) {
      clusters.push({
        hash,
        dork: getShodanFaviconDork(hash),
        matchedSoftware: entry.matched,
        hosts: entry.hosts,
      });
    }
  }

  return clusters;
}

/**
 * Optional Shodan query for external internet-wide assets sharing this favicon.
 * Hard Gate Rule #26: Strictly additive. Degrades gracefully if no key is configured or on error.
 */
export async function queryShodanFavicon(
  hash: number,
  apiKey: string
): Promise<{ total: number } | null> {
  if (!apiKey || apiKey.trim() === "") {
    return null;
  }

  try {
    const url = `https://api.shodan.io/shodan/host/search?key=${encodeURIComponent(apiKey.trim())}&query=${encodeURIComponent(`http.favicon.hash:${hash}`)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { total?: number };
    return { total: typeof data.total === "number" ? data.total : 0 };
  } catch {
    return null;
  }
}
