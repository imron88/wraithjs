import { describe, it, expect, beforeEach } from "vitest";
import {
  checkRateLimit,
  recordHit,
  rateLimitHeaders,
  resetRateLimit,
  resetAllRateLimits,
} from "./rateLimit.js";

describe("rateLimit", () => {
  const TEST_KEY = "test-api-key-001";
  const config = { requestsPerMinute: 3, requestsPerDay: 5 };

  beforeEach(() => {
    resetAllRateLimits();
  });

  it("allows requests under the per-minute limit", () => {
    const result = checkRateLimit(TEST_KEY, config);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(2); // 3 limit - 0 existing - 1 current = 2
    recordHit(TEST_KEY);
  });

  it("blocks requests at the per-minute limit", () => {
    for (let i = 0; i < 3; i++) {
      const r = checkRateLimit(TEST_KEY, config);
      expect(r.allowed).toBe(true);
      recordHit(TEST_KEY);
    }

    const blocked = checkRateLimit(TEST_KEY, config);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it("blocks requests at the per-day limit", () => {
    // Use a high per-minute limit but low per-day
    const dayConfig = { requestsPerMinute: 100, requestsPerDay: 2 };

    for (let i = 0; i < 2; i++) {
      const r = checkRateLimit(TEST_KEY, dayConfig);
      expect(r.allowed).toBe(true);
      recordHit(TEST_KEY);
    }

    const blocked = checkRateLimit(TEST_KEY, dayConfig);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("rateLimitHeaders includes Retry-After when blocked", () => {
    for (let i = 0; i < 3; i++) {
      checkRateLimit(TEST_KEY, config);
      recordHit(TEST_KEY);
    }

    const blocked = checkRateLimit(TEST_KEY, config);
    const headers = rateLimitHeaders(blocked);

    expect(headers["X-RateLimit-Limit"]).toBe("3");
    expect(headers["X-RateLimit-Remaining"]).toBe("0");
    expect(headers["Retry-After"]).toBeDefined();
    expect(parseInt(headers["Retry-After"]!)).toBeGreaterThan(0);
  });

  it("rateLimitHeaders includes standard headers when allowed", () => {
    const result = checkRateLimit(TEST_KEY, config);
    const headers = rateLimitHeaders(result);

    expect(headers["X-RateLimit-Limit"]).toBe("3");
    expect(headers["X-RateLimit-Remaining"]).toBeDefined();
    expect(headers["X-RateLimit-Reset"]).toBeDefined();
    expect(headers["Retry-After"]).toBeUndefined();
  });

  it("resetRateLimit clears state for a specific key", () => {
    for (let i = 0; i < 3; i++) {
      checkRateLimit(TEST_KEY, config);
      recordHit(TEST_KEY);
    }

    expect(checkRateLimit(TEST_KEY, config).allowed).toBe(false);

    resetRateLimit(TEST_KEY);

    expect(checkRateLimit(TEST_KEY, config).allowed).toBe(true);
  });

  it("isolates rate limits between different keys", () => {
    const KEY_A = "key-a";
    const KEY_B = "key-b";

    for (let i = 0; i < 3; i++) {
      checkRateLimit(KEY_A, config);
      recordHit(KEY_A);
    }

    expect(checkRateLimit(KEY_A, config).allowed).toBe(false);
    expect(checkRateLimit(KEY_B, config).allowed).toBe(true);
  });
});
