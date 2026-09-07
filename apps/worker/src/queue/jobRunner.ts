import { prisma } from "@wraithjs/db";
import { runScanPipeline } from "../pipeline.js";

export async function processNextJob(): Promise<boolean> {
  // Find next pending job
  const job = await prisma.job.findFirst({
    where: { status: "pending" },
    orderBy: { createdAt: "asc" },
  });

  if (!job) {
    return false;
  }

  console.log(`[JobRunner] Claiming pending job ${job.id} (type: ${job.type})`);

  // Lock the job
  await prisma.job.update({
    where: { id: job.id },
    data: {
      status: "processing",
      lockedAt: new Date(),
    },
  });

  if (job.scanId) {
    try {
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
