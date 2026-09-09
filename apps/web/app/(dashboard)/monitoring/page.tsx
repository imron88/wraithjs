import React from "react";
import { prisma } from "@wraithjs/db";
import { MonitoringClient, MonitoredTargetItem } from "./MonitoringClient";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  const targets = await prisma.target.findMany({
    orderBy: [{ isMonitored: "desc" }, { updatedAt: "desc" }],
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

  const formattedTargets: MonitoredTargetItem[] = targets.map((t) => {
    const activeScanRaw = t.scans.find((s) => s.status === "running" || s.status === "queued") || null;
    const completedScans = t.scans.filter((s) => s.status === "completed");
    const latestCompletedRaw = completedScans[0] || null;
    const prevCompletedRaw = completedScans[1] || null;

    const latestScan = t.scans[0]
      ? {
          id: t.scans[0].id,
          status: t.scans[0].status,
          mode: t.scans[0].mode,
          findingsCount: t.scans[0].findingsCount,
          wafFingerprint: t.scans[0].wafFingerprint,
          createdAt: t.scans[0].createdAt.toISOString(),
          startedAt: t.scans[0].startedAt?.toISOString() || null,
          finishedAt: t.scans[0].finishedAt?.toISOString() || null,
        }
      : null;

    const latestCompletedScan = latestCompletedRaw
      ? {
          id: latestCompletedRaw.id,
          status: latestCompletedRaw.status,
          mode: latestCompletedRaw.mode,
          findingsCount: latestCompletedRaw.findingsCount,
          wafFingerprint: latestCompletedRaw.wafFingerprint,
          createdAt: latestCompletedRaw.createdAt.toISOString(),
          startedAt: latestCompletedRaw.startedAt?.toISOString() || null,
          finishedAt: latestCompletedRaw.finishedAt?.toISOString() || null,
        }
      : null;

    const activeScan = activeScanRaw
      ? {
          id: activeScanRaw.id,
          status: activeScanRaw.status,
          mode: activeScanRaw.mode,
          findingsCount: activeScanRaw.findingsCount,
          createdAt: activeScanRaw.createdAt.toISOString(),
        }
      : null;

    const previousScan = prevCompletedRaw
      ? {
          id: prevCompletedRaw.id,
          status: prevCompletedRaw.status,
          findingsCount: prevCompletedRaw.findingsCount,
          finishedAt: prevCompletedRaw.finishedAt?.toISOString() || null,
        }
      : null;

    return {
      id: t.id,
      value: t.value,
      kind: t.kind,
      ports: t.ports,
      ipv6Enabled: t.ipv6Enabled,
      isMonitored: t.isMonitored,
      monitoringInterval: t.monitoringInterval || "24h",
      monitoringMode: t.monitoringMode || "domain",
      nextRunAt: t.nextRunAt?.toISOString() || null,
      lastScannedAt: t.lastScannedAt?.toISOString() || null,
      lastDiffNewCount: t.lastDiffNewCount,
      lastDiffResolvedCount: t.lastDiffResolvedCount,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      latestScan,
      latestCompletedScan,
      activeScan,
      previousScan,
    };
  });

  return <MonitoringClient initialTargets={formattedTargets} />;
}

