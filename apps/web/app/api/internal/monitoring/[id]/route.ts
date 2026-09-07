import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { calculateNextRun } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/internal/monitoring/[id]
 * Updates monitoring configuration (isMonitored, interval, mode).
 */
export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const body = await request.json();
    const { isMonitored, interval, mode } = body;

    const existing = await prisma.target.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Target not found" }, { status: 404 });
    }

    const updateData: any = {};

    if (typeof isMonitored === "boolean") {
      updateData.isMonitored = isMonitored;
      if (isMonitored) {
        // Resuming: set nextRunAt if currently past or null
        const targetInterval = interval || existing.monitoringInterval || "24h";
        updateData.nextRunAt = calculateNextRun(targetInterval);
      } else {
        // Pausing
        updateData.nextRunAt = null;
      }
    }

    if (interval) {
      updateData.monitoringInterval = interval;
      if (existing.isMonitored || isMonitored) {
        updateData.nextRunAt = calculateNextRun(interval);
      }
    }

    if (mode) {
      updateData.monitoringMode = mode;
    }

    const updated = await prisma.target.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(
      {
        target: {
          id: updated.id,
          value: updated.value,
          isMonitored: updated.isMonitored,
          monitoringInterval: updated.monitoringInterval,
          monitoringMode: updated.monitoringMode,
          nextRunAt: updated.nextRunAt,
          lastDiffNewCount: updated.lastDiffNewCount,
          lastDiffResolvedCount: updated.lastDiffResolvedCount,
        },
      },
      { status: 200 }
    );
  } catch (err: any) {
    console.error("[Monitoring API] PATCH error:", err);
    return NextResponse.json({ error: "Failed to update target monitoring" }, { status: 500 });
  }
}

/**
 * DELETE /api/internal/monitoring/[id]
 * Disables continuous monitoring on the target.
 */
export async function DELETE(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;

    const existing = await prisma.target.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Target not found" }, { status: 404 });
    }

    const updated = await prisma.target.update({
      where: { id },
      data: {
        isMonitored: false,
        nextRunAt: null,
      },
    });

    return NextResponse.json(
      { message: "Monitoring disabled successfully", targetId: updated.id },
      { status: 200 }
    );
  } catch (err: any) {
    console.error("[Monitoring API] DELETE error:", err);
    return NextResponse.json({ error: "Failed to disable monitoring" }, { status: 500 });
  }
}
