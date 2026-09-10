import dotenv from "dotenv";
import { prisma } from "@wraithjs/db";
import { loadConfig } from "@wraithjs/shared";
import { loadDetectionRules } from "@wraithjs/rules";
import { processNextJob, claimNextJob, executeClaimedJob, recoverStaleJobs } from "./queue/jobRunner.js";
import { checkAndQueueMonitoredScans, calculateNextRun } from "./scheduler/monitorScheduler.js";

dotenv.config();

const config = loadConfig();
const rules = loadDetectionRules();
const MAX_CONCURRENT_JOBS = parseInt(process.env.MAX_CONCURRENT_JOBS || "2", 10);

console.log("=========================================");
console.log(`[Worker] Starting WraithJS Worker Engine v${config.app.version}`);
console.log(`[Worker] Loaded ${rules.length} detection rules.`);
console.log(`[Worker] Concurrency limit: ${MAX_CONCURRENT_JOBS} simultaneous job(s).`);
console.log("=========================================");

let isRunning = true;
let activeJobsCount = 0;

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

// Keep heartbeat active every 5s independently of active job execution
const heartbeatTimer = setInterval(() => {
  if (isRunning) {
    updateHeartbeat().catch(() => {});
  }
}, 5000);

async function pollJobs() {
  // Recover any stale or interrupted jobs on startup
  await recoverStaleJobs();
  await updateHeartbeat();

  while (isRunning) {
    try {
      await updateHeartbeat();

      // Check and queue any scheduled monitored target scans due
      await checkAndQueueMonitoredScans();

      // Claim and process pending jobs up to concurrency limit
      while (activeJobsCount < MAX_CONCURRENT_JOBS && isRunning) {
        const job = await claimNextJob();
        if (!job) break;

        activeJobsCount++;
        executeClaimedJob(job)
          .catch((err) => {
            console.error(`[Worker] Unhandled error executing job ${job.id}:`, err);
          })
          .finally(() => {
            activeJobsCount--;
          });
      }
    } catch (err) {
      console.error("[Worker] Error in job poll loop:", err);
    }

    // Sleep 1.5 seconds before next poll check
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

// Handle graceful shutdown
process.on("SIGINT", () => {
  console.log("\n[Worker] Received SIGINT. Shutting down gracefully...");
  isRunning = false;
  clearInterval(heartbeatTimer);
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("\n[Worker] Received SIGTERM. Shutting down gracefully...");
  isRunning = false;
  process.exit(0);
});

// If executed directly as main module, start poll loop
const isDirectRun = process.argv[1] && (process.argv[1].endsWith("index.ts") || process.argv[1].endsWith("index.js"));
if (isDirectRun) {
  pollJobs().catch((err) => {
    console.error("[Worker] Fatal error in worker:", err);
    process.exit(1);
  });
}

export { processNextJob, updateHeartbeat, checkAndQueueMonitoredScans, calculateNextRun };
export * from "./appmap/appMapScanner.js";
