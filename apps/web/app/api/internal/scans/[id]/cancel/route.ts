import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id: scanId } = await props.params;

    const scan = await prisma.scan.findUnique({
      where: { id: scanId },
    });

    if (!scan) {
      return NextResponse.json({ error: "Scan not found" }, { status: 404 });
    }

    if (["completed", "failed", "cancelled"].includes(scan.status)) {
      return NextResponse.json(
        { error: `Cannot cancel scan in state "${scan.status}"` },
        { status: 400 }
      );
    }

    // Mark scan as cancelled
    const updatedScan = await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: "cancelled",
        finishedAt: new Date(),
      },
    });

    // Mark pending or processing jobs as cancelled
    await prisma.job.updateMany({
      where: {
        scanId,
        status: { in: ["pending", "processing"] },
      },
      data: {
        status: "cancelled",
      },
    });

    // Create cancellation event
    await prisma.scanEvent.create({
      data: {
        scanId,
        message: "Scan was manually cancelled by user.",
        level: "warn",
        step: "cancelled",
      },
    });

    return NextResponse.json({
      success: true,
      status: "cancelled",
      scan: updatedScan,
    });
  } catch (err) {
    console.error("[API internal/scans/[id]/cancel] POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
