/**
 * WraithJS Favicon Intelligence & Shodan MurmurHash3 (mmh3) Implementation
 *
 * Computes 32-bit signed MurmurHash3 x86 on RFC 2045 MIME Base64-encoded
 * favicon bytes, matching Shodan's http.favicon.hash algorithm exactly.
 * Operates 100% offline with zero external dependencies (Rule #11, Rule #26).
 */

export function murmurHash3_x86_32(key: Buffer | string, seed: number = 0): number {
  const buf = typeof key === "string" ? Buffer.from(key, "utf8") : key;
  const len = buf.length;
  let h1 = seed >>> 0;

  const c1 = 0xcc9e2d51 >>> 0;
  const c2 = 0x1b873593 >>> 0;

  const nblocks = Math.floor(len / 4);

  for (let i = 0; i < nblocks; i++) {
    const i4 = i * 4;
    let k1 =
      ((buf[i4] ?? 0) & 0xff) |
      (((buf[i4 + 1] ?? 0) & 0xff) << 8) |
      (((buf[i4 + 2] ?? 0) & 0xff) << 16) |
      (((buf[i4 + 3] ?? 0) & 0xff) << 24);

    k1 = Math.imul(k1, c1) >>> 0;
    k1 = ((k1 << 15) | (k1 >>> 17)) >>> 0;
    k1 = Math.imul(k1, c2) >>> 0;

    h1 = (h1 ^ k1) >>> 0;
    h1 = ((h1 << 13) | (h1 >>> 19)) >>> 0;
    h1 = (Math.imul(h1, 5) + 0xe6546b64) >>> 0;
  }

  const tailIndex = nblocks * 4;
  let k1 = 0;
  const remaining = len & 3;

  if (remaining === 3) {
    k1 ^= ((buf[tailIndex + 2] ?? 0) & 0xff) << 16;
  }
  if (remaining >= 2) {
    k1 ^= ((buf[tailIndex + 1] ?? 0) & 0xff) << 8;
  }
  if (remaining >= 1) {
    k1 ^= (buf[tailIndex] ?? 0) & 0xff;
    k1 = Math.imul(k1, c1) >>> 0;
    k1 = ((k1 << 15) | (k1 >>> 17)) >>> 0;
    k1 = Math.imul(k1, c2) >>> 0;
    h1 = (h1 ^ k1) >>> 0;
  }

  h1 = (h1 ^ len) >>> 0;
  h1 = (h1 ^ (h1 >>> 16)) >>> 0;
  h1 = Math.imul(h1, 0x85ebca6b) >>> 0;
  h1 = (h1 ^ (h1 >>> 13)) >>> 0;
  h1 = Math.imul(h1, 0xc2b2ae35) >>> 0;
  h1 = (h1 ^ (h1 >>> 16)) >>> 0;

  return h1 | 0; // 32-bit signed integer
}

/**
 * Computes Shodan-compatible favicon hash (http.favicon.hash).
 * 1. Base64 encode the binary buffer.
 * 2. Format with RFC 2045 MIME newlines (every 76 characters) + trailing newline.
 * 3. MurmurHash3 x86_32 on the formatted string.
 */
export function computeShodanFaviconHash(buffer: Buffer): number {
  const base64 = buffer.toString("base64");
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += 76) {
    chunks.push(base64.slice(i, i + 76));
  }
  const formatted = chunks.join("\n") + "\n";
  return murmurHash3_x86_32(Buffer.from(formatted, "utf8"), 0);
}

/**
 * Formats Shodan dork query string for a favicon hash.
 */
export function getShodanFaviconDork(hash: number): string {
  return `http.favicon.hash:${hash}`;
}
