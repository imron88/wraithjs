import dns from "node:dns/promises";
import { CandidateHost, LiveHost } from "./types.js";

interface FilterOptions {
  ports?: number[];
  ipv6Enabled?: boolean;
  maxSubdomains?: number;
  timeoutMs?: number;
}

export async function filterLiveHosts(
  candidates: CandidateHost[],
  options: FilterOptions = {}
): Promise<LiveHost[]> {
  const maxHosts = options.maxSubdomains ?? 200;
  const timeout = Math.min(options.timeoutMs ?? 5000, 3500);
  const defaultPorts = options.ports && options.ports.length > 0 ? options.ports : [80, 443];

  const liveHosts: LiveHost[] = [];
  const candidateSlice = candidates.slice(0, maxHosts);

  const CONCURRENCY = 20;

  for (let i = 0; i < candidateSlice.length; i += CONCURRENCY) {
    const chunk = candidateSlice.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map(async (candidate): Promise<LiveHost[]> => {
        const cleanHost = candidate.hostname.replace(/^\[|\]$/g, "");
        let resolvedIp = "";

        // 1. DNS Resolution
        try {
          if (cleanHost === "localhost" || cleanHost === "127.0.0.1") {
            resolvedIp = "127.0.0.1";
          } else if (cleanHost === "::1") {
            resolvedIp = "::1";
          } else if (
            cleanHost.endsWith(".localhost") ||
            cleanHost.endsWith(".local") ||
            cleanHost.endsWith(".test")
          ) {
            resolvedIp = "127.0.0.1";
          } else if (cleanHost.includes(":")) {
            resolvedIp = cleanHost;
          } else {
            const aRecords = await dns.resolve4(cleanHost).catch(() => [] as string[]);
            if (aRecords.length > 0 && aRecords[0]) {
              resolvedIp = aRecords[0];
            } else if (options.ipv6Enabled) {
              const aaaaRecords = await dns.resolve6(cleanHost).catch(() => [] as string[]);
              if (aaaaRecords.length > 0 && aaaaRecords[0]) {
                resolvedIp = aaaaRecords[0];
              }
            }
          }
        } catch {
          return [];
        }

        if (!resolvedIp) return [];

        // 2. HTTP/HTTPS reachability probe
        const hostForUrl =
          resolvedIp === "127.0.0.1" &&
          (cleanHost.endsWith(".local") || cleanHost.endsWith(".test"))
            ? "127.0.0.1"
            : cleanHost.includes(":")
            ? `[${cleanHost}]`
            : cleanHost;

        const candidateLiveHosts: LiveHost[] = [];

        for (const port of defaultPorts) {
          const protocols: Array<"https" | "http"> = port === 443 ? ["https", "http"] : ["http", "https"];
          for (const proto of protocols) {
            const url = `${proto}://${hostForUrl}:${port}/`;
            try {
              let res = await fetch(url, {
                method: "HEAD",
                signal: AbortSignal.timeout(timeout),
                headers: {
                  "User-Agent": "Mozilla/5.0 WraithJS/2.0",
                  Host: cleanHost,
                },
              }).catch(() => null);

              // If HEAD gave 405 Method Not Allowed, try GET
              if (res && res.status === 405) {
                res = await fetch(url, {
                  method: "GET",
                  signal: AbortSignal.timeout(timeout),
                  headers: { "User-Agent": "Mozilla/5.0 WraithJS/2.0" },
                }).catch(() => null);
              }

              if (res && res.status < 500) {
                candidateLiveHosts.push({
                  hostname: cleanHost,
                  ip: resolvedIp,
                  port,
                  protocol: proto,
                  alive: true,
                });
                break; // Port is alive, avoid duplicate entry on alternative protocol
              }
            } catch {
              // Port unreachable
            }
          }
        }

        return candidateLiveHosts;
      })
    );

    for (const res of settled) {
      if (res.status === "fulfilled" && Array.isArray(res.value)) {
        liveHosts.push(...res.value);
      }
    }
  }

  return liveHosts;
}
