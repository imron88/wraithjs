import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id: findingId } = await props.params;
    let reason = "Known False Positive";

    try {
      const body = await request.json();
      if (body?.reason && typeof body.reason === "string" && body.reason.trim()) {
        reason = body.reason.trim();
      }
    } catch {
      // Body may be empty, fallback to default reason
    }

    const finding = await prisma.finding.findUnique({
      where: { id: findingId },
    });

    if (!finding) {
      return NextResponse.json({ error: "Finding not found" }, { status: 404 });
    }

    const updatedFinding = await prisma.finding.update({
      where: { id: findingId },
      data: {
        status: "ignored",
        ignoreReason: reason,
        ignoredAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      finding: {
        id: updatedFinding.id,
        status: updatedFinding.status,
        ignoreReason: updatedFinding.ignoreReason,
        ignoredAt: updatedFinding.ignoredAt,
      },
    });
  } catch (err) {
    console.error("[API internal/findings/[id]/ignore] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
