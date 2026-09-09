import test from "node:test";
import assert from "node:assert/strict";
import {
  murmurHash3_x86_32,
  computeShodanFaviconHash,
  getShodanFaviconDork,
} from "./favicon.js";

test("favicon: murmurHash3_x86_32 matches standard test vectors", () => {
  assert.equal(murmurHash3_x86_32(""), 0);
  assert.equal(
    murmurHash3_x86_32("The quick brown fox jumps over the lazy dog"),
    776992547
  );
});

test("favicon: computeShodanFaviconHash produces 32-bit signed integer matching RFC 2045", () => {
  const data = Buffer.from("WRAITHJS_FAVICON_TEST_BYTES_0123456789");
  const hash = computeShodanFaviconHash(data);
  assert.equal(typeof hash, "number");
  assert.equal(Number.isInteger(hash), true);
  // Verified against Python mmh3.hash(base64.encodebytes(b'...'))
  assert.equal(hash, 718874364);
});

test("favicon: computeShodanFaviconHash handles multi-chunk buffer (>76 chars)", () => {
  const buf500 = Buffer.from(Array.from({ length: 500 }, (_, i) => i % 256));
  const hash = computeShodanFaviconHash(buf500);
  // Verified against Python mmh3.hash(base64.encodebytes(bytes([i % 256 for i in range(500)])))
  assert.equal(hash, 943954035);
});

test("favicon: getShodanFaviconDork formats correct Shodan search filter", () => {
  assert.equal(getShodanFaviconDork(116323821), "http.favicon.hash:116323821");
  assert.equal(getShodanFaviconDork(-1007807204), "http.favicon.hash:-1007807204");
});
