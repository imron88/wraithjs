import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import {
  hashApiKey,
  loadConfig,
  checkRateLimit,
  recordHit,
  rateLimitHeaders,
} from "@wraithjs/shared";

export interface ApiKeyAuthResult {
  apiKeyId: string;
  apiKeyName: string;
  headers: Record<string, string>;
}

/**
 * Authenticates an incoming request using API key (Bearer token).
 * Returns the authenticated key info + rate limit headers, or a NextResponse error.
 *
 * Usage in route handlers:
 *   const auth = await authenticateApiKey(request);
 *   if (auth instanceof NextResponse) return auth; // Error response
 *   // auth is ApiKeyAuthResult
 */
export async function authenticateApiKey(
  request: Request
): Promise<ApiKeyAuthResult | NextResponse> {
  const authHeader = request.headers.get("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return NextResponse.json(
      { success: false, error: "Missing or invalid Authorization header. Use: Bearer <api_key>" },
      { status: 401 }
    );
  }

  const rawKey = authHeader.slice(7).trim();

  if (!rawKey || !rawKey.startsWith("wrth_")) {
    return NextResponse.json(
      { success: false, error: "Invalid API key format. Keys start with wrth_" },
      { status: 401 }
    );
  }

  const hashed = hashApiKey(rawKey);

  const apiKey = await prisma.apiKey.findUnique({
    where: { hashedKey: hashed },
  });

  if (!apiKey) {
    return NextResponse.json(
      { success: false, error: "Invalid API key" },
      { status: 401 }
    );
  }

  if (apiKey.revokedAt) {
    return NextResponse.json(
      { success: false, error: "API key has been revoked" },
      { status: 401 }
    );
  }

  // Rate limiting (Rule #9)
  const config = loadConfig();
  const rateLimitConfig = {
    requestsPerMinute: apiKey.rateLimitPerMin || config.rateLimits.apiV1.requestsPerMinute,
    requestsPerDay: apiKey.rateLimitPerDay || config.rateLimits.apiV1.requestsPerDay,
  };

  const rlResult = checkRateLimit(apiKey.id, rateLimitConfig);
  const rlHeaders = rateLimitHeaders(rlResult);

  if (!rlResult.allowed) {
    return NextResponse.json(
      { success: false, error: "Rate limit exceeded. Please retry later." },
      { status: 429, headers: rlHeaders }
    );
  }

  // Record the hit and update lastUsedAt
  recordHit(apiKey.id);

  // Fire-and-forget lastUsedAt update (don't block the response)
  prisma.apiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => {
    // Swallow — non-critical
  });

  return {
    apiKeyId: apiKey.id,
    apiKeyName: apiKey.name,
    headers: rlHeaders,
  };
}

/**
 * Helper to create a JSON response with rate limit headers merged in.
 */
export function apiResponse(
  data: Record<string, unknown>,
  rlHeaders: Record<string, string>,
  status = 200
): NextResponse {
  return NextResponse.json(data, { status, headers: rlHeaders });
}
