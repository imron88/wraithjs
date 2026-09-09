export interface MxRecord {
  exchange: string;
  priority: number;
}

export interface DnsRecordInventory {
  a: string[];
  aaaa: string[];
  cname: string[];
  mx: MxRecord[];
  txt: string[][];
  ns: string[];
}

export function createEmptyDnsInventory(): DnsRecordInventory {
  return {
    a: [],
    aaaa: [],
    cname: [],
    mx: [],
    txt: [],
    ns: [],
  };
}

export function formatDnsInventorySummary(inventory: DnsRecordInventory): string {
  const parts: string[] = [];
  if (inventory.a.length > 0) parts.push(`A: ${inventory.a.join(", ")}`);
  if (inventory.aaaa.length > 0) parts.push(`AAAA: ${inventory.aaaa.join(", ")}`);
  if (inventory.cname.length > 0) parts.push(`CNAME: ${inventory.cname.join(", ")}`);
  if (inventory.mx.length > 0) {
    parts.push(`MX: ${inventory.mx.map((m) => `${m.exchange} (${m.priority})`).join(", ")}`);
  }
  if (inventory.ns.length > 0) parts.push(`NS: ${inventory.ns.join(", ")}`);
  if (inventory.txt.length > 0) {
    parts.push(`TXT: ${inventory.txt.map((t) => t.join(" ")).join(" | ")}`);
  }
  return parts.join("; ") || "No DNS records resolved";
}
