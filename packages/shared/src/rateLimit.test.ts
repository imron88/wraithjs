import test from "node:test";
import assert from "node:assert/strict";
import {
  checkRateLimit,
  recordHit,
  rateLimitHeaders,
  resetRateLimit,
  resetAllRateLimits,
} from "./rateLimit.js";

test("rateLimit: allows requests under the per-minute limit", () => {
  resetAllRateLimits();
  const TEST_KEY = "test-api-key-001";
  const config = { requestsPerMinute: 3, requestsPerDay: 5 };

  const result = checkRateLimit(TEST_KEY, config);
  assert.equal(result.allowed, true);
  assert.equal(result.remaining, 2); // 3 limit - 0 existing - 1 current = 2
  recordHit(TEST_KEY);
});

test("rateLimit: blocks requests at the per-minute limit", () => {
  resetAllRateLimits();
  const TEST_KEY = "test-api-key-001";
  const config = { requestsPerMinute: 3, requestsPerDay: 5 };

  for (let i = 0; i < 3; i++) {
    const r = checkRateLimit(TEST_KEY, config);
    assert.equal(r.allowed, true);
    recordHit(TEST_KEY);
  }

  const blocked = checkRateLimit(TEST_KEY, config);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok((blocked.retryAfterSec ?? 0) > 0);
});

test("rateLimit: blocks requests at the per-day limit", () => {
  resetAllRateLimits();
  const TEST_KEY = "test-api-key-001";
  const dayConfig = { requestsPerMinute: 100, requestsPerDay: 2 };

  for (let i = 0; i < 2; i++) {
    const r = checkRateLimit(TEST_KEY, dayConfig);
    assert.equal(r.allowed, true);
    recordHit(TEST_KEY);
  }

  const blocked = checkRateLimit(TEST_KEY, dayConfig);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
});

test("rateLimit: rateLimitHeaders includes Retry-After when blocked", () => {
  resetAllRateLimits();
  const TEST_KEY = "test-api-key-001";
  const config = { requestsPerMinute: 3, requestsPerDay: 5 };

  for (let i = 0; i < 3; i++) {
    checkRateLimit(TEST_KEY, config);
    recordHit(TEST_KEY);
  }

  const blocked = checkRateLimit(TEST_KEY, config);
  const headers = rateLimitHeaders(blocked);

  assert.equal(headers["X-RateLimit-Limit"], "3");
  assert.equal(headers["X-RateLimit-Remaining"], "0");
  assert.ok(headers["Retry-After"] !== undefined);
  assert.ok(parseInt(headers["Retry-After"]!) > 0);
});

test("rateLimit: rateLimitHeaders includes standard headers when allowed", () => {
  resetAllRateLimits();
  const TEST_KEY = "test-api-key-001";
  const config = { requestsPerMinute: 3, requestsPerDay: 5 };

  const result = checkRateLimit(TEST_KEY, config);
  const headers = rateLimitHeaders(result);

  assert.equal(headers["X-RateLimit-Limit"], "3");
  assert.ok(headers["X-RateLimit-Remaining"] !== undefined);
  assert.ok(headers["X-RateLimit-Reset"] !== undefined);
  assert.equal(headers["Retry-After"], undefined);
});

test("rateLimit: resetRateLimit clears state for a specific key", () => {
  resetAllRateLimits();
  const TEST_KEY = "test-api-key-001";
  const config = { requestsPerMinute: 3, requestsPerDay: 5 };

  for (let i = 0; i < 3; i++) {
    checkRateLimit(TEST_KEY, config);
    recordHit(TEST_KEY);
  }

  assert.equal(checkRateLimit(TEST_KEY, config).allowed, false);
  resetRateLimit(TEST_KEY);
  assert.equal(checkRateLimit(TEST_KEY, config).allowed, true);
});

test("rateLimit: isolates rate limits between different keys", () => {
  resetAllRateLimits();
  const config = { requestsPerMinute: 3, requestsPerDay: 5 };
  const KEY_A = "key-a";
  const KEY_B = "key-b";

  for (let i = 0; i < 3; i++) {
    checkRateLimit(KEY_A, config);
    recordHit(KEY_A);
  }

  assert.equal(checkRateLimit(KEY_A, config).allowed, false);
  assert.equal(checkRateLimit(KEY_B, config).allowed, true);
});
