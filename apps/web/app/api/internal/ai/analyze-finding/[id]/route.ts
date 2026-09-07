import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { getStoredAIConfig } from "@/lib/ai/aiConfig";
import { getAIAdapter } from "@wraithjs/shared";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const config = await getStoredAIConfig();

    if (!config || !config.enabled) {
      return NextResponse.json(
        { success: false, error: "AI Security Intelligence is not enabled in Settings." },
        { status: 400 }
      );
    }

    const finding = await prisma.finding.findUnique({
      where: { id },
    });

    if (!finding) {
      return NextResponse.json(
        { success: false, error: `Finding '${id}' not found.` },
        { status: 404 }
      );
    }

    const adapter = getAIAdapter(config.provider);
    const analysis = await adapter.analyzeFinding(config, {
      id: finding.id,
      category: finding.category,
      severity: finding.severity,
      confidence: finding.confidence,
      redactedValue: finding.redactedValue,
      fileLine: finding.fileLine,
      rawSnippet: finding.rawSnippet,
    });

    const updated = await prisma.finding.update({
      where: { id: finding.id },
      data: {
        aiImpact: analysis.impact,
        aiExploitation: analysis.exploitationPath,
        aiRemediation: analysis.remediation,
      },
    });

    return NextResponse.json({
      success: true,
      finding: {
        id: updated.id,
        aiImpact: updated.aiImpact,
        aiExploitation: updated.aiExploitation,
        aiRemediation: updated.aiRemediation,
      },
    });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: errMsg }, { status: 500 });
  }
}
