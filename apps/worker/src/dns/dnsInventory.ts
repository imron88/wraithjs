import dns from "node:dns/promises";
import { DnsRecordInventory, createEmptyDnsInventory } from "@wraithjs/shared";

/**
 * Resolves the full DNS record inventory for a given hostname.
 * Safely handles individual query failures, returning empty lists for unconfigured records.
 */
export async function getDnsRecordInventory(hostname: string): Promise<DnsRecordInventory> {
  const inventory = createEmptyDnsInventory();
  const cleanHost = hostname.replace(/^\[|\]$/g, "").split(":")[0] || hostname;

  // Don't attempt external DNS resolution on localhost / loopback IPs / local test domains
  if (
    cleanHost === "localhost" ||
    cleanHost === "127.0.0.1" ||
    cleanHost === "::1" ||
    cleanHost.endsWith(".localhost") ||
    cleanHost.endsWith(".local") ||
    cleanHost.endsWith(".test")
  ) {
    inventory.a = ["127.0.0.1"];
    return inventory;
  }

  // 1. Resolve A records (IPv4)
  try {
    const a = await dns.resolve4(cleanHost);
    if (Array.isArray(a)) inventory.a = a;
  } catch {}

  // 2. Resolve AAAA records (IPv6)
  try {
    const aaaa = await dns.resolve6(cleanHost);
    if (Array.isArray(aaaa)) inventory.aaaa = aaaa;
  } catch {}

  // 3. Resolve CNAME records
  try {
    const cname = await dns.resolveCname(cleanHost);
    if (Array.isArray(cname)) inventory.cname = cname;
  } catch {}

  // 4. Resolve MX records
  try {
    const mx = await dns.resolveMx(cleanHost);
    if (Array.isArray(mx)) {
      inventory.mx = mx.map((m) => ({
        exchange: m.exchange,
        priority: m.priority,
      }));
    }
  } catch {}

  // 5. Resolve TXT records
  try {
    const txt = await dns.resolveTxt(cleanHost);
    if (Array.isArray(txt)) inventory.txt = txt;
  } catch {}

  // 6. Resolve NS records (nameservers)
  try {
    const ns = await dns.resolveNs(cleanHost);
    if (Array.isArray(ns)) inventory.ns = ns;
  } catch {}

  return inventory;
}
