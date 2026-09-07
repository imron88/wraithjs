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
    const hostname = candidate.hostname;
    let resolvedIp = "";

    // 1. DNS Resolution
    try {
      if (hostname === "localhost" || hostname === "127.0.0.1") {
        resolvedIp = "127.0.0.1";
      } else {
        const aRecords = await dns.resolve4(hostname).catch(() => [] as string[]);
        if (aRecords.length > 0 && aRecords[0]) {
          resolvedIp = aRecords[0];
        } else if (options.ipv6Enabled) {
          const aaaaRecords = await dns.resolve6(hostname).catch(() => [] as string[]);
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
    for (const port of defaultPorts) {
      const protocols: Array<"https" | "http"> = port === 443 ? ["https", "http"] : ["http", "https"];
      for (const proto of protocols) {
        const url = `${proto}://${hostname}:${port}/`;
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
              hostname,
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
