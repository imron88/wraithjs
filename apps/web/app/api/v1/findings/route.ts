import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { authenticateApiKey, apiResponse } from "@/lib/apiKeyAuth";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/findings — List all findings across scans with filters.
 */
export async function GET(request: Request) {
  const auth = await authenticateApiKey(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(request.url);

    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "50", 10)), 200);
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10));
    const scanId = searchParams.get("scanId");
    const severity = searchParams.get("severity");
    const status = searchParams.get("status") || "active";
    const category = searchParams.get("category");

    const where: Record<string, unknown> = {};

    if (status !== "all") {
      where.status = status;
    }

    if (scanId) {
      where.scanId = scanId;
    }

    if (severity && severity !== "all") {
      where.severity = severity.toLowerCase();
    }

    if (category && category !== "all") {
      where.category = category;
    }

    const [total, findings] = await Promise.all([
      prisma.finding.count({ where }),
      prisma.finding.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          scanId: true,
          category: true,
          severity: true,
          confidence: true,
          redactedValue: true,
          rawSnippet: true,
          metadata: true,
          fileLine: true,
          status: true,
          aiImpact: true,
          aiRemediation: true,
          aiRank: true,
          createdAt: true,
          scan: {
            select: {
              id: true,
              mode: true,
              target: {
                select: { id: true, value: true },
              },
            },
          },
        },
      }),
    ]);

    return apiResponse(
      {
        success: true,
        data: findings,
        pagination: { total, limit, offset, hasMore: offset + limit < total },
      },
      auth.headers
    );
  } catch (err) {
    console.error("[API v1/findings] GET error:", err);
    return apiResponse(
      { success: false, error: "Internal server error" },
      auth.headers,
      500
    );
  }
}
