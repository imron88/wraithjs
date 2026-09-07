import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { getStoredAIConfig } from "@/lib/ai/aiConfig";
import { getAIAdapter } from "@wraithjs/shared";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ scanId: string }> }
) {
  try {
    const { scanId } = await params;
    const config = await getStoredAIConfig();

    if (!config || !config.enabled) {
      return NextResponse.json(
        { success: false, error: "AI Security Intelligence is not enabled in Settings." },
        { status: 400 }
      );
    }

    const scan = await prisma.scan.findUnique({
      where: { id: scanId },
      include: {
        target: true,
        findings: {
          where: { status: "active" },
        },
      },
    });

    if (!scan) {
      return NextResponse.json(
        { success: false, error: `Scan '${scanId}' not found.` },
        { status: 404 }
      );
    }

    const adapter = getAIAdapter(config.provider);
    const triage = await adapter.runGhostTriage(config, {
      scanId: scan.id,
      targetValue: scan.target.value,
      findings: scan.findings.map((f) => ({
        id: f.id,
        category: f.category,
        severity: f.severity,
        confidence: f.confidence,
        redactedValue: f.redactedValue,
        fileLine: f.fileLine,
        rawSnippet: f.rawSnippet,
      })),
    });

    // Update scan with triage summary
    await prisma.scan.update({
      where: { id: scan.id },
      data: {
        aiSummary: triage.triageSummary,
      },
    });

    // Update individual finding ranks if provided
    if (triage.rankings && triage.rankings.length > 0) {
      for (const rankItem of triage.rankings) {
        if (rankItem.findingId && typeof rankItem.rank === "number") {
          await prisma.finding
            .update({
              where: { id: rankItem.findingId },
              data: {
                aiRank: rankItem.rank,
              },
            })
            .catch(() => {});
        }
      }
    }

    return NextResponse.json({
      success: true,
      triage: {
        scanId: scan.id,
        triageSummary: triage.triageSummary,
        rankings: triage.rankings,
        deobfuscationNotes: triage.deobfuscationNotes,
      },
    });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: errMsg }, { status: 500 });
  }
}
