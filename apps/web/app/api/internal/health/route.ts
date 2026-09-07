import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";

export async function GET() {
  let dbHealthy = false;
  let workerHealthy = false;
  let lastHeartbeat: string | null = null;

  try {
    // Check DB
    await prisma.$queryRaw`SELECT 1`;
    dbHealthy = true;

    // Check worker heartbeat
    const heartbeatSetting = await prisma.setting.findUnique({
      where: { key: "worker_heartbeat" },
    });

    if (heartbeatSetting?.value) {
      lastHeartbeat = heartbeatSetting.value;
      const hbTime = new Date(heartbeatSetting.value).getTime();
      const diffSeconds = (Date.now() - hbTime) / 1000;
      // Worker is considered healthy if heartbeat was recorded within 15 seconds
      workerHealthy = diffSeconds < 15;
    }
  } catch (err) {
    console.error("[Health Check Error]:", err);
  }

  const overallStatus = dbHealthy && workerHealthy ? "healthy" : dbHealthy ? "degraded" : "unhealthy";

  return NextResponse.json({
    status: overallStatus,
    database: dbHealthy ? "connected" : "disconnected",
    worker: workerHealthy ? "active" : "inactive",
    lastHeartbeat,
    timestamp: new Date().toISOString(),
  });
}
