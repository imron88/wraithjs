import { prisma } from "@wraithjs/db";
import { runScanPipeline, ScanCancelledError } from "../pipeline.js";
import { dispatchWebhooksForEvent } from "../webhook/dispatcher.js";

export async function recoverStaleJobs(): Promise<void> {
  try {
    const staleJobs = await prisma.job.findMany({
      where: { status: "processing" },
    });
    for (const job of staleJobs) {
      console.log(`[JobRunner] Recovering interrupted job ${job.id} (scan: ${job.scanId}) back to pending.`);
      await prisma.job.update({
        where: { id: job.id },
        data: { status: "pending", lockedAt: null },
      });
      if (job.scanId) {
        await prisma.scan.update({
          where: { id: job.scanId },
          data: { status: "queued" },
        });
      }
    }

    // Also recover any scans left in 'running' status from a previous process crash
    const strandedScans = await prisma.scan.findMany({
      where: { status: "running" },
      include: { jobs: true },
    });
    for (const scan of strandedScans) {
      const activeJob = scan.jobs.find((j) => j.status === "processing" || j.status === "pending");
      if (!activeJob) {
        console.log(`[JobRunner] Re-queueing stranded running scan ${scan.id}.`);
        await prisma.scan.update({
          where: { id: scan.id },
          data: { status: "queued" },
        });
        await prisma.job.create({
          data: {
            type: "scan",
            scanId: scan.id,
            payload: JSON.stringify({ scanId: scan.id }),
            status: "pending",
          },
        });
      } else if (activeJob.status !== "pending") {
        await prisma.job.update({
          where: { id: activeJob.id },
          data: { status: "pending", lockedAt: null },
        });
        await prisma.scan.update({
          where: { id: scan.id },
          data: { status: "queued" },
        });
      }
    }
  } catch (err) {
    console.error("[JobRunner] Failed to recover stale jobs:", err);
  }
}

export interface ClaimedJob {
  id: string;
  type: string;
  scanId: string | null;
  payload: string | null;
  status: string;
  createdAt: Date;
}

export async function claimNextJob(): Promise<ClaimedJob | null> {
  const pendingJob = await prisma.job.findFirst({
    where: { status: "pending" },
    orderBy: { createdAt: "asc" },
  });

  if (!pendingJob) {
    return null;
  }

  // Atomically claim the job
  const res = await prisma.job.updateMany({
    where: { id: pendingJob.id, status: "pending" },
    data: {
      status: "processing",
      lockedAt: new Date(),
    },
  });

  if (res.count === 0) {
    return null;
  }

  console.log(`[JobRunner] Successfully claimed pending job ${pendingJob.id} (type: ${pendingJob.type}, scan: ${pendingJob.scanId})`);
  return pendingJob as unknown as ClaimedJob;
}

export async function executeClaimedJob(job: ClaimedJob): Promise<boolean> {
  if (job.scanId) {
    try {
      // Check if scan was cancelled prior to execution
      const currentScan = await prisma.scan.findUnique({
        where: { id: job.scanId },
        select: { status: true },
      });
      if (currentScan?.status === "cancelled") {
        console.log(`[JobRunner] Scan ${job.scanId} was cancelled before starting.`);
        await prisma.job.update({
          where: { id: job.id },
          data: { status: "cancelled" },
        });
        return true;
      }

      // Mark scan as running
      await prisma.scan.update({
        where: { id: job.scanId },
        data: {
          status: "running",
          startedAt: new Date(),
        },
      });

      // Execute pipeline
      await runScanPipeline(job.scanId);

      // Mark job completed
      await prisma.job.update({
        where: { id: job.id },
        data: {
          status: "completed",
        },
      });

      console.log(`[JobRunner] Successfully completed job ${job.id} for scan ${job.scanId}`);
    } catch (err: any) {
      const isCancelled =
        err instanceof ScanCancelledError ||
        err?.name === "ScanCancelledError" ||
        err?.message?.includes("cancelled");

      if (isCancelled) {
        console.log(`[JobRunner] Job ${job.id} for scan ${job.scanId} was cancelled.`);
        await prisma.job.update({
          where: { id: job.id },
          data: { status: "cancelled" },
        });
        return true;
      }

      console.error(`[JobRunner] Job ${job.id} failed:`, err);
      const errorMessage = err?.message || String(err);

      await prisma.job.update({
        where: { id: job.id },
        data: {
          status: "failed",
          error: errorMessage,
        },
      });

      await prisma.scan.update({
        where: { id: job.scanId },
        data: {
          status: "failed",
          error: errorMessage,
          finishedAt: new Date(),
        },
      });

      await prisma.scanEvent.create({
        data: {
          scanId: job.scanId,
          message: `Scan pipeline encountered fatal error: ${errorMessage}`,
          level: "error",
          step: "failed",
        },
      });

      // Dispatch scan.failed webhooks (Phase 11)
      const failedScan = await prisma.scan.findUnique({
        where: { id: job.scanId },
        include: { target: true },
      });
      if (failedScan) {
        await dispatchWebhooksForEvent("scan.failed", failedScan, []);
      }
    }
  } else {
    // If no scanId associated, just complete
    await prisma.job.update({
      where: { id: job.id },
      data: { status: "completed" },
    });
  }

  return true;
}

export async function processNextJob(): Promise<boolean> {
  const job = await claimNextJob();
  if (!job) return false;
  return executeClaimedJob(job);
}
