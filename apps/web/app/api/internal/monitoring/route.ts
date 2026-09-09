import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { calculateNextRun } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/internal/monitoring
 * Returns all monitored targets (or targets with monitoring status), with recent scans and deltas.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const all = searchParams.get("all") === "true";

    const targets = await prisma.target.findMany({
      where: all ? undefined : { isMonitored: true },
      orderBy: [{ updatedAt: "desc" }],
      include: {
        scans: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            status: true,
            mode: true,
            findingsCount: true,
            wafFingerprint: true,
            createdAt: true,
            startedAt: true,
            finishedAt: true,
          },
        },
      },
    });

    const formattedTargets = targets.map((t) => {
      const activeScan = t.scans.find((s) => s.status === "running" || s.status === "queued") || null;
      const completedScans = t.scans.filter((s) => s.status === "completed");
      const latestCompletedScan = completedScans[0] || null;
      const previousScan = completedScans[1] || null;
      const latestScan = t.scans[0] || null;

      return {
        id: t.id,
        value: t.value,
        kind: t.kind,
        ports: t.ports,
        ipv6Enabled: t.ipv6Enabled,
        isMonitored: t.isMonitored,
        monitoringInterval: t.monitoringInterval || "24h",
        monitoringMode: t.monitoringMode || "domain",
        nextRunAt: t.nextRunAt,
        lastScannedAt: t.lastScannedAt,
        lastDiffNewCount: t.lastDiffNewCount,
        lastDiffResolvedCount: t.lastDiffResolvedCount,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        latestScan,
        latestCompletedScan,
        activeScan,
        previousScan,
      };
    });

    return NextResponse.json({ targets: formattedTargets }, { status: 200 });
  } catch (err: any) {
    console.error("[Monitoring API] GET error:", err);
    return NextResponse.json({ error: "Failed to fetch monitored targets" }, { status: 500 });
  }
}

/**
 * POST /api/internal/monitoring
 * Registers a target for continuous scheduled monitoring.
 * Body: { value?: string, targetId?: string, interval?: string, mode?: string, runBaseline?: boolean }
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      targetId,
      value,
      interval = "24h",
      mode = "domain",
      ports,
      ipv6Enabled = false,
      runBaseline = false,
    } = body;

    let target = null;

    if (targetId) {
      target = await prisma.target.findUnique({ where: { id: targetId } });
      if (!target) {
        return NextResponse.json({ error: "Target not found" }, { status: 404 });
      }

      const nextRunAt = calculateNextRun(interval);
      target = await prisma.target.update({
        where: { id: targetId },
        data: {
          isMonitored: true,
          monitoringInterval: interval,
          monitoringMode: mode,
          nextRunAt,
        },
      });
    } else if (value) {
      const trimmedValue = value.trim();
      const nextRunAt = calculateNextRun(interval);

      target = await prisma.target.create({
        data: {
          value: trimmedValue,
          kind: "domain",
          ports: ports ? String(ports) : null,
          ipv6Enabled: Boolean(ipv6Enabled),
          isMonitored: true,
          monitoringInterval: interval,
          monitoringMode: mode,
          nextRunAt,
        },
      });
    } else {
      return NextResponse.json({ error: "targetId or value is required" }, { status: 400 });
    }

    let scanId: string | null = null;
    let jobId: string | null = null;

    // If requested or if the target has never been scanned, queue an initial baseline scan immediately
    const existingScansCount = await prisma.scan.count({ where: { targetId: target.id } });
    if (runBaseline || existingScansCount === 0) {
      const scan = await prisma.scan.create({
        data: {
          targetId: target.id,
          mode: mode || "domain",
          status: "queued",
        },
      });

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

      await prisma.scanEvent.create({
        data: {
          scanId: scan.id,
          message: `Baseline scan initiated for monitored target ${target.value}`,
          step: "init",
          level: "info",
        },
      });

      scanId = scan.id;
      jobId = job.id;
    }

    return NextResponse.json(
      {
        target: {
          id: target.id,
          value: target.value,
          isMonitored: target.isMonitored,
          monitoringInterval: target.monitoringInterval,
          monitoringMode: target.monitoringMode,
          nextRunAt: target.nextRunAt,
          lastDiffNewCount: target.lastDiffNewCount,
          lastDiffResolvedCount: target.lastDiffResolvedCount,
        },
        scanId,
        jobId,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[Monitoring API] POST error:", err);
    return NextResponse.json({ error: "Failed to enable monitoring" }, { status: 500 });
  }
}
