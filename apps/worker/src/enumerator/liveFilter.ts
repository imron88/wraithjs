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
  const timeout = options.timeoutMs ?? 5000;
  const defaultPorts = options.ports && options.ports.length > 0 ? options.ports : [80, 443];

  const liveHosts: LiveHost[] = [];
  const candidateSlice = candidates.slice(0, maxHosts);

  for (const candidate of candidateSlice) {
    const cleanHost = candidate.hostname.replace(/^\[|\]$/g, "");
    let resolvedIp = "";

    // 1. DNS Resolution
    try {
      if (cleanHost === "localhost" || cleanHost === "127.0.0.1") {
        resolvedIp = "127.0.0.1";
      } else if (cleanHost === "::1") {
        resolvedIp = "::1";
      } else if (cleanHost.includes(":")) {
        // Raw IPv6 address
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
      continue;
    }

    if (!resolvedIp) {
      continue;
    }

    // 2. HTTP/HTTPS reachability probe
    let isAlive = false;
    const hostForUrl = cleanHost.includes(":") ? `[${cleanHost}]` : cleanHost;

    for (const port of defaultPorts) {
      const protocols: Array<"https" | "http"> = port === 443 ? ["https", "http"] : ["http", "https"];
      for (const proto of protocols) {
        const url = `${proto}://${hostForUrl}:${port}/`;
        try {
          const res = await fetch(url, {
            method: "HEAD",
            signal: AbortSignal.timeout(timeout),
          }).catch(async () => {
            return await fetch(url, {
              method: "GET",
              signal: AbortSignal.timeout(timeout),
            });
          });

          if (res && res.status < 500) {
            liveHosts.push({
              hostname: cleanHost,
              ip: resolvedIp,
              port,
              protocol: proto,
              alive: true,
            });
            isAlive = true;
            break;
          }
        } catch {
          // Port unreachable
        }
      }
      if (isAlive) break;
    }
  }

  return liveHosts;
}
