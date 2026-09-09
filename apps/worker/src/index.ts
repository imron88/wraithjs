import dotenv from "dotenv";
import { prisma } from "@wraithjs/db";
import { loadConfig } from "@wraithjs/shared";
import { loadDetectionRules } from "@wraithjs/rules";
import { processNextJob, recoverStaleJobs } from "./queue/jobRunner.js";
import { checkAndQueueMonitoredScans, calculateNextRun } from "./scheduler/monitorScheduler.js";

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

      // Attempt to claim and process next pending job
      const processed = await processNextJob();
      if (processed) {
        // If we processed a job, immediately check for another without delay
        continue;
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
