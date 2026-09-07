import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { calculateNextRun } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/internal/monitoring/[id]/trigger
 * Manually triggers an immediate re-scan for a monitored target ("Check Now").
 */
export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;

    const target = await prisma.target.findUnique({
      where: { id },
    });

    if (!target) {
      return NextResponse.json({ error: "Target not found" }, { status: 404 });
    }

    // Check if there is already an active scan
    const activeScan = await prisma.scan.findFirst({
      where: {
        targetId: target.id,
        status: { in: ["queued", "running"] },
      },
    });

    if (activeScan) {
      return NextResponse.json(
        {
          error: "A scan is already in progress for this target",
          scanId: activeScan.id,
        },
        { status: 409 }
      );
    }

    // Create new scan
    const scan = await prisma.scan.create({
      data: {
        targetId: target.id,
        mode: target.monitoringMode || "domain",
        status: "queued",
      },
    });

    // Create job
    const job = await prisma.job.create({
      data: {
        type: "scan",
        payload: JSON.stringify({
          scanId: scan.id,
          targetId: target.id,
          isMonitoredRun: true,
        }),
        scanId: scan.id,
        status: "pending",
      },
    });

    // Advance nextRunAt
    const nextRunAt = calculateNextRun(target.monitoringInterval || "24h");
    await prisma.target.update({
      where: { id: target.id },
      data: { nextRunAt },
    });

    // Log event
    await prisma.scanEvent.create({
      data: {
        scanId: scan.id,
        message: `Manual monitoring check triggered (next scheduled check: ${nextRunAt.toUTCString()})`,
        step: "init",
        level: "info",
      },
    });

    return NextResponse.json(
      {
        message: "Monitoring scan triggered successfully",
        scanId: scan.id,
        jobId: job.id,
        targetId: target.id,
        nextRunAt,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[Monitoring API] Trigger error:", err);
    return NextResponse.json({ error: "Failed to trigger scan" }, { status: 500 });
  }
}
