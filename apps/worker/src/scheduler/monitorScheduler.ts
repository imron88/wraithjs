import { prisma } from "@wraithjs/db";

/**
 * Parses an interval string (e.g. "1h", "6h", "12h", "24h", "7d", "30m") into a future Date.
 */
export function calculateNextRun(intervalStr?: string | null, baseDate: Date = new Date()): Date {
  const defaultMs = 24 * 60 * 60 * 1000; // 24 hours
  if (!intervalStr) {
    return new Date(baseDate.getTime() + defaultMs);
  }

  const trimmed = intervalStr.trim().toLowerCase();
  const match = trimmed.match(/^(\d+)\s*([mhd])$/);
  if (!match) {
    return new Date(baseDate.getTime() + defaultMs);
  }

  const value = parseInt(match[1]!, 10);
  const unit = match[2]!;

  let multiplier = 1000;
  if (unit === "m") {
    multiplier = 60 * 1000;
  } else if (unit === "h") {
    multiplier = 60 * 60 * 1000;
  } else if (unit === "d") {
    multiplier = 24 * 60 * 60 * 1000;
  }

  return new Date(baseDate.getTime() + value * multiplier);
}

export interface QueuedMonitorScan {
  scanId: string;
  jobId: string;
  targetId: string;
  targetValue: string;
}

/**
 * Inspects all active monitored targets and queues new scans for any whose schedule is due.
 */
export async function checkAndQueueMonitoredScans(): Promise<QueuedMonitorScan[]> {
  const now = new Date();
  const dueTargets = await prisma.target.findMany({
    where: {
      isMonitored: true,
      OR: [
        { nextRunAt: { lte: now } },
        { nextRunAt: null },
      ],
    },
  });

  if (dueTargets.length === 0) {
    return [];
  }

  const queued: QueuedMonitorScan[] = [];

  for (const target of dueTargets) {
    try {
      // Check if target already has an in-flight or queued scan
      const activeScan = await prisma.scan.findFirst({
        where: {
          targetId: target.id,
          status: { in: ["queued", "running"] },
        },
      });

      if (activeScan) {
        // Target is already running or queued; avoid redundant concurrent scans
        continue;
      }

      // Compute next scheduled run timestamp
      const nextRunAt = calculateNextRun(target.monitoringInterval || "24h", now);

      // Create new Scan
      const scan = await prisma.scan.create({
        data: {
          targetId: target.id,
          mode: target.monitoringMode || "domain",
          status: "queued",
        },
      });

      // Create new Job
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
      await prisma.target.update({
        where: { id: target.id },
        data: { nextRunAt },
      });

      // Log initial scheduled scan event
      await prisma.scanEvent.create({
        data: {
          scanId: scan.id,
          message: `Scheduled monitoring check queued (interval: ${target.monitoringInterval || "24h"}, next check: ${nextRunAt.toUTCString()})`,
          step: "init",
          level: "info",
        },
      });

      queued.push({
        scanId: scan.id,
        jobId: job.id,
        targetId: target.id,
        targetValue: target.value,
      });

      console.log(`[MonitorScheduler] Queued scan ${scan.id} for monitored target ${target.value} (next: ${nextRunAt.toISOString()})`);
    } catch (err) {
      console.error(`[MonitorScheduler] Failed to queue monitored scan for target ${target.id}:`, err);
    }
  }

  return queued;
}
