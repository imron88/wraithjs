import { CandidateHost } from "../types.js";

const TIMEOUT_MS = 5000;

function isLocalOrPrivate(domain: string): boolean {
  const unbracketed = domain.replace(/^\[|\]$/g, "").trim().toLowerCase();
  if (unbracketed === "::1" || (unbracketed.match(/:/g) || []).length > 1) {
    return true;
  }
  const clean = (unbracketed.split(":")[0] || "").toLowerCase();
  if (
    clean === "localhost" ||
    clean === "127.0.0.1" ||
    clean.endsWith(".local") ||
    clean.endsWith(".test") ||
    clean.endsWith(".example") ||
    clean.endsWith(".invalid") ||
    clean.startsWith("10.") ||
    clean.startsWith("192.168.") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(clean)
  ) {
    return true;
  }
  return false;
}

function cleanSubdomain(sub: string, rootDomain: string): string | null {
  let hostname = sub.trim().toLowerCase();
  if (hostname.startsWith("*.")) {
    hostname = hostname.slice(2);
  }
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(hostname)) {
    return null;
  }
  if (hostname === rootDomain || hostname.endsWith(`.${rootDomain}`)) {
    return hostname;
  }
  return null;
}

async function fetchCrtSh(domain: string): Promise<string[]> {
  const res = await fetch(`https://crt.sh/?q=%.${domain}&output=json`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{ name_value?: string }>;
  const subs = new Set<string>();
  for (const item of data) {
    if (item.name_value) {
      const parts = item.name_value.split("\n");
      for (const p of parts) {
        const cleaned = cleanSubdomain(p, domain);
        if (cleaned) subs.add(cleaned);
      }
    }
  }
  return Array.from(subs);
}

async function fetchHackerTarget(domain: string): Promise<string[]> {
  const res = await fetch(`https://api.hackertarget.com/hostsearch/?q=${domain}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const text = await res.text();
  if (text.includes("error") || text.includes("API count exceeded")) return [];
  const subs = new Set<string>();
  for (const line of text.split("\n")) {
    const parts = line.split(",");
    const first = parts[0];
    if (first) {
      const cleaned = cleanSubdomain(first, domain);
      if (cleaned) subs.add(cleaned);
    }
  }
  return Array.from(subs);
}

async function fetchAlienVault(domain: string): Promise<string[]> {
  const res = await fetch(`https://otx.alienvault.com/api/v1/indicators/domain/${domain}/passive_dns`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { passive_dns?: Array<{ hostname?: string }> };
  const subs = new Set<string>();
  if (Array.isArray(data.passive_dns)) {
    for (const record of data.passive_dns) {
      if (record.hostname) {
        const cleaned = cleanSubdomain(record.hostname, domain);
        if (cleaned) subs.add(cleaned);
      }
    }
  }
  return Array.from(subs);
}

async function fetchAnubis(domain: string): Promise<string[]> {
  const res = await fetch(`https://jldc.me/anubis/subdomains/${domain}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as string[];
  const subs = new Set<string>();
  if (Array.isArray(data)) {
    for (const item of data) {
      const cleaned = cleanSubdomain(item, domain);
      if (cleaned) subs.add(cleaned);
    }
  }
  return Array.from(subs);
}

async function fetchThreatMiner(domain: string): Promise<string[]> {
  const res = await fetch(`https://api.threatminer.org/v2/domain.php?q=${domain}&rt=5`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: string[] };
  const subs = new Set<string>();
  if (Array.isArray(data.results)) {
    for (const item of data.results) {
      if (item) {
        const cleaned = cleanSubdomain(item, domain);
        if (cleaned) subs.add(cleaned);
      }
    }
  }
  return Array.from(subs);
}

async function fetchSublist3r(domain: string): Promise<string[]> {
  const res = await fetch(`https://api.sublist3r.com/search.php?domain=${domain}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as string[];
  const subs = new Set<string>();
  if (Array.isArray(data)) {
    for (const item of data) {
      const cleaned = cleanSubdomain(item, domain);
      if (cleaned) subs.add(cleaned);
    }
  }
  return Array.from(subs);
}

async function fetchRapidDNS(domain: string): Promise<string[]> {
  const res = await fetch(`https://rapiddns.io/subdomain/${domain}?full=1`, {
    headers: { "User-Agent": "WraithJS/2.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const regex = /<td>([a-zA-Z0-9.-]+)<\/td>/g;
  const subs = new Set<string>();
  let match;
  while ((match = regex.exec(html)) !== null) {
    const matchedSub = match[1];
    if (matchedSub) {
      const cleaned = cleanSubdomain(matchedSub, domain);
      if (cleaned) subs.add(cleaned);
    }
  }
  return Array.from(subs);
}

async function fetchUrlScan(domain: string): Promise<string[]> {
  const res = await fetch(`https://urlscan.io/api/v1/search/?q=domain:${domain}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: Array<{ page?: { domain?: string } }> };
  const subs = new Set<string>();
  if (Array.isArray(data.results)) {
    for (const item of data.results) {
      if (item.page?.domain) {
        const cleaned = cleanSubdomain(item.page.domain, domain);
        if (cleaned) subs.add(cleaned);
      }
    }
  }
  return Array.from(subs);
}

async function fetchCertSpotter(domain: string): Promise<string[]> {
  const res = await fetch(
    `https://api.certspotter.com/v1/issuances?domain=${domain}&include_subdomains=true&expand=dns_names`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) }
  );
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{ dns_names?: string[] }>;
  const subs = new Set<string>();
  if (Array.isArray(data)) {
    for (const item of data) {
      if (Array.isArray(item.dns_names)) {
        for (const name of item.dns_names) {
          if (name) {
            const cleaned = cleanSubdomain(name, domain);
            if (cleaned) subs.add(cleaned);
          }
        }
      }
    }
  }
  return Array.from(subs);
}

async function fetchArchiveOrg(domain: string): Promise<string[]> {
  const res = await fetch(
    `https://web.archive.org/cdx/search/cdx?url=*.${domain}/*&output=json&collapse=urlkey&fl=original&limit=1000`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) }
  );
  if (!res.ok) return [];
  const data = (await res.json()) as string[][];
  const subs = new Set<string>();
  if (Array.isArray(data)) {
    for (let i = 1; i < data.length; i++) {
      try {
        const row = data[i];
        const urlStr = row?.[0];
        if (urlStr) {
          const parsed = new URL(urlStr.startsWith("http") ? urlStr : `http://${urlStr}`);
          const cleaned = cleanSubdomain(parsed.hostname, domain);
          if (cleaned) subs.add(cleaned);
        }
      } catch {
        // ignore malformed URLs in archive
      }
    }
  }
  return Array.from(subs);
}

export async function enumeratePassiveSubdomains(domain: string): Promise<CandidateHost[]> {
  const unbracketed = domain.replace(/^\[|\]$/g, "").trim().toLowerCase();
  const isIpv6 = unbracketed === "::1" || (unbracketed.match(/:/g) || []).length > 1;
  const cleanDomain = isIpv6 ? unbracketed : (unbracketed.split(":")[0] || "").toLowerCase();
  const results: CandidateHost[] = [];
  const seen = new Set<string>();

  // Always include the target domain itself
  seen.add(cleanDomain);
  results.push({ hostname: cleanDomain, source: "target" });

  if (isLocalOrPrivate(cleanDomain)) {
    return results;
  }

  // Strip leading www. for passive OSINT querying so we query the apex domain (e.g. pinterest.com)
  const queryDomain = cleanDomain.replace(/^www\./, "");
  if (queryDomain !== cleanDomain && !seen.has(queryDomain)) {
    seen.add(queryDomain);
    results.push({ hostname: queryDomain, source: "target" });
  }

  const sources: Array<{ name: string; fn: () => Promise<string[]> }> = [
    { name: "crt.sh", fn: () => fetchCrtSh(queryDomain) },
    { name: "hackertarget", fn: () => fetchHackerTarget(queryDomain) },
    { name: "alienvault", fn: () => fetchAlienVault(queryDomain) },
    { name: "anubis", fn: () => fetchAnubis(queryDomain) },
    { name: "threatminer", fn: () => fetchThreatMiner(queryDomain) },
    { name: "sublist3r", fn: () => fetchSublist3r(queryDomain) },
    { name: "rapiddns", fn: () => fetchRapidDNS(queryDomain) },
    { name: "urlscan", fn: () => fetchUrlScan(queryDomain) },
    { name: "certspotter", fn: () => fetchCertSpotter(queryDomain) },
    { name: "archive.org", fn: () => fetchArchiveOrg(queryDomain) },
  ];

  const outcomes = await Promise.allSettled(sources.map((s) => s.fn()));

  outcomes.forEach((outcome, idx) => {
    if (outcome.status === "fulfilled") {
      const source = sources[idx];
      const sourceName = source ? source.name : "unknown";
      for (const host of outcome.value) {
        if (!seen.has(host)) {
          seen.add(host);
          results.push({ hostname: host, source: sourceName });
        }
      }
    }
  });

  return results;
}
