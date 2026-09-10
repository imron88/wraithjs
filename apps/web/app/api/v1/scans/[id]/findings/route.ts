import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { authenticateApiKey, apiResponse } from "@/lib/apiKeyAuth";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/scans/[id]/findings — Get findings for a specific scan.
 */
export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateApiKey(request);
  if (auth instanceof NextResponse) return auth;

  try {
    const { id: scanId } = await props.params;
    const { searchParams } = new URL(request.url);

    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "50", 10)), 200);
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10));
    const severity = searchParams.get("severity");
    const category = searchParams.get("category");
    const status = searchParams.get("status") || "active";

    // Verify scan exists
    const scan = await prisma.scan.findUnique({
      where: { id: scanId },
      select: { id: true },
    });

    if (!scan) {
      return apiResponse(
        { success: false, error: "Scan not found" },
        auth.headers,
        404
      );
    }

    const where: Record<string, unknown> = { scanId };

    if (status !== "all") {
      where.status = status;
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
          category: true,
          severity: true,
          confidence: true,
          redactedValue: true,
          rawSnippet: true,
          metadata: true,
          fileLine: true,
          status: true,
          aiImpact: true,
          aiExploitation: true,
          aiRemediation: true,
          aiRank: true,
          createdAt: true,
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
    console.error("[API v1/scans/[id]/findings] GET error:", err);
    return apiResponse(
      { success: false, error: "Internal server error" },
      auth.headers,
      500
    );
  }
}
