import dotenv from "dotenv";
import { prisma } from "@wraithjs/db";
import { loadConfig } from "@wraithjs/shared";
import { loadDetectionRules } from "@wraithjs/rules";

dotenv.config();

const config = loadConfig();
const rules = loadDetectionRules();

console.log("=========================================");
console.log(`[Worker] Starting WraithJS Worker Engine v${config.app.version}`);
console.log(`[Worker] Loaded ${rules.length} detection rules.`);
console.log("=========================================");

let isRunning = true;

async function updateHeartbeat() {
  try {
    await prisma.setting.upsert({
      where: { key: "worker_heartbeat" },
      update: { value: new Date().toISOString() },
      create: { key: "worker_heartbeat", value: new Date().toISOString() },
    });
  } catch (err) {
    console.error("[Worker] Failed to write heartbeat:", err);
  }
}

async function pollJobs() {
  while (isRunning) {
    try {
      await updateHeartbeat();

      // Look for pending job
      const job = await prisma.job.findFirst({
        where: { status: "pending" },
        orderBy: { createdAt: "asc" },
      });

      if (job) {
        console.log(`[Worker] Found job ${job.id} (type: ${job.type}). Marking locked.`);
        await prisma.job.update({
          where: { id: job.id },
          data: {
            status: "processing",
            lockedAt: new Date(),
          },
        });

        // Phase 1 will implement full scan execution. For Phase 0, we acknowledge the job:
        console.log(`[Worker] Job ${job.id} acknowledged in worker.`);
      }
    } catch (err) {
      console.error("[Worker] Error in job poll loop:", err);
    }

    // Sleep 2 seconds before next poll
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

// Handle graceful shutdown
process.on("SIGINT", () => {
  console.log("\n[Worker] Received SIGINT. Shutting down gracefully...");
  isRunning = false;
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("\n[Worker] Received SIGTERM. Shutting down gracefully...");
  isRunning = false;
  process.exit(0);
});

pollJobs().catch((err) => {
  console.error("[Worker] Fatal error in worker:", err);
  process.exit(1);
});
