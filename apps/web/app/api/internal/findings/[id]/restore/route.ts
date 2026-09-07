import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id: findingId } = await props.params;

    const finding = await prisma.finding.findUnique({
      where: { id: findingId },
    });

    if (!finding) {
      return NextResponse.json({ error: "Finding not found" }, { status: 404 });
    }

    const updatedFinding = await prisma.finding.update({
      where: { id: findingId },
      data: {
        status: "active",
        ignoreReason: null,
        ignoredAt: null,
      },
    });

    return NextResponse.json({
      success: true,
      finding: {
        id: updatedFinding.id,
        status: updatedFinding.status,
        ignoreReason: null,
        ignoredAt: null,
      },
    });
  } catch (err) {
    console.error("[API internal/findings/[id]/restore] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
