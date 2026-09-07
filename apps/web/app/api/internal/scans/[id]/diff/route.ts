import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { computeScanDiff, FindingDiffItem } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

interface RouteProps {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, props: RouteProps) {
  try {
    const { id } = await props.params;
    const { searchParams } = new URL(request.url);
    const compareWithId = searchParams.get("compareWith");

    // Fetch current scan with target and findings
    const currentScan = await prisma.scan.findUnique({
      where: { id },
      include: {
        target: {
          select: { id: true, value: true, kind: true },
        },
        findings: {
          select: {
            id: true,
            scanId: true,
            category: true,
            severity: true,
            confidence: true,
            redactedValue: true,
            fileLine: true,
            rawSnippet: true,
            status: true,
            createdAt: true,
            asset: {
              select: { url: true },
            },
          },
        },
      },
    });

    if (!currentScan) {
      return NextResponse.json({ error: "Scan not found" }, { status: 404 });
    }

    // Find previous scan (either specified or immediate predecessor for the same target)
    let previousScan = null;
    if (compareWithId) {
      previousScan = await prisma.scan.findUnique({
        where: { id: compareWithId },
        include: {
          findings: {
            select: {
              id: true,
              scanId: true,
              category: true,
              severity: true,
              confidence: true,
              redactedValue: true,
              fileLine: true,
              rawSnippet: true,
              status: true,
              createdAt: true,
              asset: {
                select: { url: true },
              },
            },
          },
        },
      });
    } else {
      previousScan = await prisma.scan.findFirst({
        where: {
          targetId: currentScan.targetId,
          createdAt: { lt: currentScan.createdAt },
          status: "completed",
        },
        orderBy: { createdAt: "desc" },
        include: {
          findings: {
            select: {
              id: true,
              scanId: true,
              category: true,
              severity: true,
              confidence: true,
              redactedValue: true,
              fileLine: true,
              rawSnippet: true,
              status: true,
              createdAt: true,
              asset: {
                select: { url: true },
              },
            },
          },
        },
      });
    }

    // Transform findings for diff calculation (Strictly Rule 4 compliant: no encryptedValue)
    const currentMapped: (FindingDiffItem & { assetUrl?: string | null })[] = currentScan.findings.map(
      (f) => ({
        id: f.id,
        category: f.category,
        severity: f.severity,
        confidence: f.confidence,
        fileLine: f.fileLine,
        redactedValue: f.redactedValue,
        rawSnippet: f.rawSnippet,
        status: f.status,
        createdAt: f.createdAt.toISOString(),
        assetUrl: f.asset?.url || null,
      })
    );

    const prevMapped: (FindingDiffItem & { assetUrl?: string | null })[] = (
      previousScan?.findings || []
    ).map((f) => ({
      id: f.id,
      category: f.category,
      severity: f.severity,
      confidence: f.confidence,
      fileLine: f.fileLine,
      redactedValue: f.redactedValue,
      rawSnippet: f.rawSnippet,
      status: f.status,
      createdAt: f.createdAt.toISOString(),
      assetUrl: f.asset?.url || null,
    }));

    const diff = computeScanDiff(currentMapped, prevMapped);

    return NextResponse.json({
      currentScan: {
        id: currentScan.id,
        target: currentScan.target,
        mode: currentScan.mode,
        status: currentScan.status,
        createdAt: currentScan.createdAt.toISOString(),
        finishedAt: currentScan.finishedAt?.toISOString() || null,
        findingsCount: currentScan.findingsCount,
      },
      previousScan: previousScan
        ? {
            id: previousScan.id,
            mode: previousScan.mode,
            status: previousScan.status,
            createdAt: previousScan.createdAt.toISOString(),
            finishedAt: previousScan.finishedAt?.toISOString() || null,
            findingsCount: previousScan.findingsCount,
          }
        : null,
      isBaseline: !previousScan,
      delta: diff.delta,
      newFindings: diff.newFindings,
      resolvedFindings: diff.resolvedFindings,
      unchangedFindings: diff.unchangedFindings,
    });
  } catch (error) {
    console.error("[GET /api/internal/scans/[id]/diff] Error:", error);
    return NextResponse.json({ error: "Failed to compute scan diff" }, { status: 500 });
  }
}
