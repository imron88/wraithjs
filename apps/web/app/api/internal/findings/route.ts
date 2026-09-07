import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status") || "active";
    const severityParam = searchParams.get("severity");
    const categoryParam = searchParams.get("category");
    const search = searchParams.get("search")?.trim();
    const scanId = searchParams.get("scanId");
    const targetId = searchParams.get("targetId");

    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "50", 10)), 200);
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10));

    // Construct Prisma where clause
    const where: Record<string, unknown> = {};

    if (statusParam === "active") {
      where.status = "active";
    } else if (statusParam === "ignored") {
      where.status = "ignored";
    } // "all" leaves where.status unset

    if (severityParam && severityParam !== "all") {
      where.severity = severityParam.toLowerCase();
    }

    if (categoryParam && categoryParam !== "all") {
      where.category = categoryParam;
    }

    if (scanId) {
      where.scanId = scanId;
    }

    if (targetId) {
      where.scan = { targetId };
    }

    if (search) {
      where.OR = [
        { redactedValue: { contains: search } },
        { fileLine: { contains: search } },
        { category: { contains: search } },
        { scan: { target: { value: { contains: search } } } },
      ];
    }

    // Execute queries in parallel: count aggregates + paginated results
    const [
      totalCount,
      activeCount,
      ignoredCount,
      criticalCount,
      highCount,
      mediumCount,
      lowCount,
      filteredTotal,
      findings,
    ] = await Promise.all([
      prisma.finding.count(),
      prisma.finding.count({ where: { status: "active" } }),
      prisma.finding.count({ where: { status: "ignored" } }),
      prisma.finding.count({ where: { status: "active", severity: "critical" } }),
      prisma.finding.count({ where: { status: "active", severity: "high" } }),
      prisma.finding.count({ where: { status: "active", severity: "medium" } }),
      prisma.finding.count({ where: { status: "active", severity: "low" } }),
      prisma.finding.count({ where }),
      prisma.finding.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          scanId: true,
          assetId: true,
          category: true,
          severity: true,
          confidence: true,
          redactedValue: true,
          fileLine: true,
          rawSnippet: true,
          status: true,
          ignoreReason: true,
          ignoredAt: true,
          createdAt: true,
          updatedAt: true,
          scan: {
            select: {
              id: true,
              mode: true,
              createdAt: true,
              target: {
                select: {
                  id: true,
                  value: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      findings,
      counts: {
        total: totalCount,
        active: activeCount,
        ignored: ignoredCount,
        critical: criticalCount,
        high: highCount,
        medium: mediumCount,
        low: lowCount,
      },
      pagination: {
        total: filteredTotal,
        limit,
        offset,
      },
    });
  } catch (err) {
    console.error("[API internal/findings] GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
