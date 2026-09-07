import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { computeScanDiff, FindingDiffItem } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const targetIdParam = searchParams.get("targetId");
    const search = searchParams.get("search")?.trim().toLowerCase();

    // Fetch targets with scans
    const targetWhere: Record<string, unknown> = {};
    if (targetIdParam) {
      targetWhere.id = targetIdParam;
    }
    if (search) {
      targetWhere.value = { contains: search };
    }

    const targets = await prisma.target.findMany({
      where: targetWhere,
      include: {
        scans: {
          orderBy: { createdAt: "asc" }, // Process chronologically for diffing
          include: {
            findings: {
              select: {
                id: true,
                category: true,
                severity: true,
                fileLine: true,
                redactedValue: true,
                status: true,
              },
            },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    let totalScansAcrossTargets = 0;
    let scansWithNewFindingsCount = 0;
    let totalResolvedAcrossTargets = 0;

    const formattedTargets = targets.map((target) => {
      totalScansAcrossTargets += target.scans.length;

      // Calculate diffs between consecutive scans for this target
      let previousFindings: FindingDiffItem[] = [];

      const targetScansWithDiff = target.scans.map((scan, index) => {
        const isBaseline = index === 0;
        const currentFindings: FindingDiffItem[] = scan.findings.map((f) => ({
          id: f.id,
          category: f.category,
          severity: f.severity,
          fileLine: f.fileLine,
          redactedValue: f.redactedValue,
          status: f.status,
        }));

        const diff = computeScanDiff(currentFindings, previousFindings);

        if (!isBaseline && diff.delta.newCount > 0) {
          scansWithNewFindingsCount++;
        }
        if (!isBaseline) {
          totalResolvedAcrossTargets += diff.delta.resolvedCount;
        }

        const durationSeconds =
          scan.startedAt && scan.finishedAt
            ? Math.max(1, Math.round((scan.finishedAt.getTime() - scan.startedAt.getTime()) / 1000))
            : scan.finishedAt && scan.createdAt
            ? Math.max(1, Math.round((scan.finishedAt.getTime() - scan.createdAt.getTime()) / 1000))
            : null;

        const previousScan = index > 0 ? target.scans[index - 1] : null;

        // Advance previousFindings for next iteration
        previousFindings = currentFindings;

        return {
          id: scan.id,
          targetId: target.id,
          targetValue: target.value,
          mode: scan.mode,
          status: scan.status,
          wafFingerprint: scan.wafFingerprint,
          totalSubdomains: scan.totalSubdomains,
          aliveSubdomains: scan.aliveSubdomains,
          jsFilesCrawled: scan.jsFilesCrawled,
          findingsCount: scan.findingsCount,
          startedAt: scan.startedAt?.toISOString() || null,
          finishedAt: scan.finishedAt?.toISOString() || null,
          createdAt: scan.createdAt.toISOString(),
          durationSeconds,
          isBaseline,
          previousScanId: previousScan?.id || null,
          previousScanDate: previousScan?.createdAt.toISOString() || null,
          delta: diff.delta,
        };
      });

      // Reverse scans so UI displays latest scans first
      const chronologicallyReversedScans = [...targetScansWithDiff].reverse();

      return {
        id: target.id,
        value: target.value,
        kind: target.kind,
        totalScans: target.scans.length,
        lastScannedAt: targetScansWithDiff[targetScansWithDiff.length - 1]?.createdAt || null,
        scans: chronologicallyReversedScans,
      };
    });

    // Flatten all scans for timeline view (ordered by createdAt desc)
    const flatTimeline = formattedTargets
      .flatMap((t) => t.scans)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return NextResponse.json({
      summary: {
        totalScans: totalScansAcrossTargets,
        totalTargets: targets.length,
        scansWithNewFindings: scansWithNewFindingsCount,
        totalResolvedFindings: totalResolvedAcrossTargets,
      },
      targets: formattedTargets,
      timeline: flatTimeline,
    });
  } catch (error) {
    console.error("[GET /api/internal/history] Error:", error);
    return NextResponse.json({ error: "Failed to fetch scan history" }, { status: 500 });
  }
}
