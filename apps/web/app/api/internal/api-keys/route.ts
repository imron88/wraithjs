import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { generateApiKey, hashApiKey, loadConfig } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/internal/api-keys — List all API keys (never returns hashes or plaintext).
 */
export async function GET() {
  try {
    const keys = await prisma.apiKey.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        rateLimitPerMin: true,
        rateLimitPerDay: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
    });

    return NextResponse.json({ success: true, keys });
  } catch (err) {
    console.error("[API api-keys] GET error:", err);
    return NextResponse.json({ error: "Failed to fetch API keys" }, { status: 500 });
  }
}

/**
 * POST /api/internal/api-keys — Create a new API key.
 * Returns the plaintext key EXACTLY ONCE (Rule #7). Only the SHA-256 hash is stored.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = (body.name || "").trim();

    if (!name) {
      return NextResponse.json(
        { success: false, error: "API key name is required" },
        { status: 400 }
      );
    }

    const config = loadConfig();
    const { key: plaintextKey, prefix } = generateApiKey();
    const hashedKey = hashApiKey(plaintextKey);

    const apiKey = await prisma.apiKey.create({
      data: {
        name,
        hashedKey,
        prefix,
        rateLimitPerMin: config.rateLimits.apiV1.requestsPerMinute,
        rateLimitPerDay: config.rateLimits.apiV1.requestsPerDay,
      },
    });

    // Return plaintext key exactly once — this is the only time it's ever visible
    return NextResponse.json(
      {
        success: true,
        key: plaintextKey, // Shown ONCE — Rule #7
        apiKey: {
          id: apiKey.id,
          name: apiKey.name,
          prefix: apiKey.prefix,
          rateLimitPerMin: apiKey.rateLimitPerMin,
          rateLimitPerDay: apiKey.rateLimitPerDay,
          createdAt: apiKey.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API api-keys] POST error:", err);
    return NextResponse.json({ error: "Failed to create API key" }, { status: 500 });
  }
}
