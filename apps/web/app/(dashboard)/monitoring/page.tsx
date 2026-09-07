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
        take: 2,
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

    const previousScan = t.scans[1]
      ? {
          id: t.scans[1].id,
          status: t.scans[1].status,
          findingsCount: t.scans[1].findingsCount,
          finishedAt: t.scans[1].finishedAt?.toISOString() || null,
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
      previousScan,
    };
  });

  return <MonitoringClient initialTargets={formattedTargets} />;
}

