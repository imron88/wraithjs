import net from "node:net";
import dns from "node:dns/promises";

export interface AxfrCheckResult {
  allowed: boolean;
  nameserver: string;
  port: number;
  domain: string;
  recordCount: number;
  recordsSample?: string[];
  error?: string;
}

/**
 * Encodes a domain name into DNS wire format labels (e.g. "sub.example.com" -> \x03sub\x07example\x03com\x00)
 */
function encodeDomainName(domain: string): Buffer {
  const parts = domain.split(".").filter(Boolean);
  const buffers: Buffer[] = [];

  for (const part of parts) {
    const partBuf = Buffer.from(part, "utf8");
    const lenBuf = Buffer.from([partBuf.length]);
    buffers.push(lenBuf, partBuf);
  }
  buffers.push(Buffer.from([0x00])); // Terminal zero length octet

  return Buffer.concat(buffers);
}

/**
 * Constructs an RFC 1035 / RFC 5936 DNS AXFR query buffer over TCP.
 * QTYPE = 252 (AXFR), QCLASS = 1 (IN).
 */
export function buildAxfrQuery(domain: string, txId = 0x1337): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(txId, 0); // Transaction ID
  header.writeUInt16BE(0x0000, 2); // Standard query flags (RD=0)
  header.writeUInt16BE(1, 4); // QDCOUNT: 1 question
  header.writeUInt16BE(0, 6); // ANCOUNT: 0
  header.writeUInt16BE(0, 8); // NSCOUNT: 0
  header.writeUInt16BE(0, 10); // ARCOUNT: 0

  const qname = encodeDomainName(domain);
  const qfooter = Buffer.alloc(4);
  qfooter.writeUInt16BE(252, 0); // QTYPE: 252 (AXFR)
  qfooter.writeUInt16BE(1, 2); // QCLASS: 1 (IN)

  const dnsMessage = Buffer.concat([header, qname, qfooter]);

  // Prepend 2-byte big-endian message length for TCP
  const tcpPrefix = Buffer.alloc(2);
  tcpPrefix.writeUInt16BE(dnsMessage.length, 0);

  return Buffer.concat([tcpPrefix, dnsMessage]);
}

/**
 * Parses a simple DNS response buffer over TCP to extract RCODE and ANCOUNT.
 */
export function parseDnsResponseHeader(data: Buffer): {
  txId: number;
  rcode: number;
  ancount: number;
} | null {
  if (data.length < 14) return null; // 2 bytes length + 12 bytes DNS header

  // If prefixed with 2-byte TCP length:
  const offset = data.length >= 14 ? 2 : 0;
  const txId = data.readUInt16BE(offset);
  const flags = data.readUInt16BE(offset + 2);
  const ancount = data.readUInt16BE(offset + 6);
  const rcode = flags & 0x000f;

  return { txId, rcode, ancount };
}

/**
 * Attempts a standard passive AXFR zone-transfer query against a specific nameserver on TCP port 53.
 * Conforms to Hard Gate Rule #25 (passive query, detection only).
 */
export function queryNameserverAxfr(
  domain: string,
  nameserverHost: string,
  port = 53,
  timeoutMs = 4000
): Promise<AxfrCheckResult> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let receivedData = Buffer.alloc(0);
    let resolved = false;

    const cleanup = () => {
      if (!socket.destroyed) {
        socket.destroy();
      }
    };

    const finish = (result: AxfrCheckResult) => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);

    socket.on("connect", () => {
      try {
        const queryPacket = buildAxfrQuery(domain);
        socket.write(queryPacket);
      } catch (err) {
        finish({
          allowed: false,
          nameserver: nameserverHost,
          port,
          domain,
          recordCount: 0,
          error: (err as Error).message,
        });
      }
    });

    socket.on("data", (chunk) => {
      receivedData = Buffer.concat([receivedData, chunk]);
      // If we have at least 14 bytes (2 bytes length + 12 bytes DNS header)
      if (receivedData.length >= 14) {
        const parsed = parseDnsResponseHeader(receivedData);
        if (parsed) {
          // RCODE 0 = NoError. If ancount > 0, server granted zone transfer!
          if (parsed.rcode === 0 && parsed.ancount > 0) {
            finish({
              allowed: true,
              nameserver: nameserverHost,
              port,
              domain,
              recordCount: parsed.ancount,
              recordsSample: [`Received ${parsed.ancount} DNS resource records via AXFR`],
            });
            return;
          } else {
            // Server responded with Refused (5), NotAuth (9), or 0 answers -> Secure
            finish({
              allowed: false,
              nameserver: nameserverHost,
              port,
              domain,
              recordCount: 0,
            });
            return;
          }
        }
      }
    });

    socket.on("timeout", () => {
      finish({
        allowed: false,
        nameserver: nameserverHost,
        port,
        domain,
        recordCount: 0,
        error: "Connection timed out",
      });
    });

    socket.on("error", (err) => {
      finish({
        allowed: false,
        nameserver: nameserverHost,
        port,
        domain,
        recordCount: 0,
        error: err.message,
      });
    });

    socket.on("close", () => {
      if (!resolved) {
        finish({
          allowed: false,
          nameserver: nameserverHost,
          port,
          domain,
          recordCount: 0,
        });
      }
    });

    try {
      socket.connect(port, nameserverHost);
    } catch (err) {
      finish({
        allowed: false,
        nameserver: nameserverHost,
        port,
        domain,
        recordCount: 0,
        error: (err as Error).message,
      });
    }
  });
}

/**
 * Checks all authoritative nameservers for a target domain for AXFR zone transfer capability.
 */
export async function checkDomainAxfr(
  domain: string,
  overrideNameservers?: string[],
  overridePort = 53
): Promise<AxfrCheckResult[]> {
  const cleanDomain = domain.replace(/^www\./, "");
  let nameservers = overrideNameservers || [];

  if (nameservers.length === 0) {
    try {
      nameservers = await dns.resolveNs(cleanDomain);
    } catch {
      nameservers = [];
    }
  }

  if (nameservers.length === 0) {
    return [];
  }

  const results: AxfrCheckResult[] = [];
  for (const ns of nameservers.slice(0, 4)) {
    const result = await queryNameserverAxfr(cleanDomain, ns, overridePort, 3500);
    results.push(result);
  }

  return results;
}
