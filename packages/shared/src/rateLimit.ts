/**
 * In-memory sliding-window rate limiter for /api/v1 routes.
 * Enforces per-minute and per-day limits per API key (Rule #9).
 * Reads defaults from wraithjs.config.yaml via loadConfig().
 */

interface RateBucket {
  /** Timestamps of requests within the current minute window */
  minuteHits: number[];
  /** Timestamps of requests within the current day window */
  dayHits: number[];
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: number; // Unix timestamp (seconds) when the oldest hit expires
  retryAfterSec?: number;
}

export interface RateLimitConfig {
  requestsPerMinute: number;
  requestsPerDay: number;
}

const DEFAULT_LIMITS: RateLimitConfig = {
  requestsPerMinute: 60,
  requestsPerDay: 1000,
};

const ONE_MINUTE_MS = 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** In-memory store keyed by API key ID */
const buckets = new Map<string, RateBucket>();

/**
 * Prunes expired timestamps from the bucket arrays.
 */
function pruneHits(hits: number[], windowMs: number, now: number): number[] {
  const cutoff = now - windowMs;
  // Since hits are always appended in order, find the first valid index
  let start = 0;
  while (start < hits.length && hits[start]! < cutoff) {
    start++;
  }
  return start === 0 ? hits : hits.slice(start);
}

/**
 * Check rate limit for a given key. Returns whether the request is allowed
 * and the remaining quota. Does NOT record the hit — call recordHit() after
 * confirming the request will proceed.
 */
export function checkRateLimit(
  keyId: string,
  config: RateLimitConfig = DEFAULT_LIMITS
): RateLimitResult {
  const now = Date.now();
  let bucket = buckets.get(keyId);

  if (!bucket) {
    bucket = { minuteHits: [], dayHits: [] };
    buckets.set(keyId, bucket);
  }

  // Prune expired hits
  bucket.minuteHits = pruneHits(bucket.minuteHits, ONE_MINUTE_MS, now);
  bucket.dayHits = pruneHits(bucket.dayHits, ONE_DAY_MS, now);

  const minuteCount = bucket.minuteHits.length;
  const dayCount = bucket.dayHits.length;

  // Check per-minute limit first (shorter window, more likely to trigger)
  if (minuteCount >= config.requestsPerMinute) {
    const oldestMinuteHit = bucket.minuteHits[0]!;
    const resetAt = Math.ceil((oldestMinuteHit + ONE_MINUTE_MS) / 1000);
    const retryAfterSec = Math.max(1, resetAt - Math.floor(now / 1000));
    return {
      allowed: false,
      remaining: 0,
      limit: config.requestsPerMinute,
      resetAt,
      retryAfterSec,
    };
  }

  // Check per-day limit
  if (dayCount >= config.requestsPerDay) {
    const oldestDayHit = bucket.dayHits[0]!;
    const resetAt = Math.ceil((oldestDayHit + ONE_DAY_MS) / 1000);
    const retryAfterSec = Math.max(1, resetAt - Math.floor(now / 1000));
    return {
      allowed: false,
      remaining: 0,
      limit: config.requestsPerDay,
      resetAt,
      retryAfterSec,
    };
  }

  const minuteRemaining = config.requestsPerMinute - minuteCount;
  const dayRemaining = config.requestsPerDay - dayCount;
  const remaining = Math.min(minuteRemaining, dayRemaining);

  // Reset time is when the oldest hit in the tighter window expires
  let resetAt: number;
  if (bucket.minuteHits.length > 0) {
    resetAt = Math.ceil((bucket.minuteHits[0]! + ONE_MINUTE_MS) / 1000);
  } else {
    resetAt = Math.ceil((now + ONE_MINUTE_MS) / 1000);
  }

  return {
    allowed: true,
    remaining: remaining - 1, // Account for the current request
    limit: config.requestsPerMinute,
    resetAt,
  };
}

/**
 * Record a hit for the given key. Call this after checkRateLimit() returns allowed=true.
 */
export function recordHit(keyId: string): void {
  const now = Date.now();
  let bucket = buckets.get(keyId);

  if (!bucket) {
    bucket = { minuteHits: [], dayHits: [] };
    buckets.set(keyId, bucket);
  }

  bucket.minuteHits.push(now);
  bucket.dayHits.push(now);
}

/**
 * Build standard rate limit response headers.
 */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(Math.max(0, result.remaining)),
    "X-RateLimit-Reset": String(result.resetAt),
  };

  if (!result.allowed && result.retryAfterSec) {
    headers["Retry-After"] = String(result.retryAfterSec);
  }

  return headers;
}

/**
 * Reset rate limit state for a key (used in tests).
 */
export function resetRateLimit(keyId: string): void {
  buckets.delete(keyId);
}

/**
 * Clear all rate limit state (used in tests).
 */
export function resetAllRateLimits(): void {
  buckets.clear();
}
