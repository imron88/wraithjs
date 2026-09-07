import React from "react";
import { prisma } from "@wraithjs/db";
import { ReportsClient, ScanReportItem } from "./ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const scans = await prisma.scan.findMany({
    where: {
      status: "completed",
    },
    orderBy: { createdAt: "desc" },
    include: {
      target: true,
      findings: {
        where: {
          status: { not: "ignored" }, // Exclude ignored findings per Phase 3
        },
        select: {
          id: true,
          severity: true,
          status: true,
        },
      },
    },
  });

  const formattedScans: ScanReportItem[] = scans.map((s) => {
    const criticalCount = s.findings.filter((f) => f.severity.toLowerCase() === "critical").length;
    const highCount = s.findings.filter((f) => f.severity.toLowerCase() === "high").length;
    const mediumCount = s.findings.filter((f) => f.severity.toLowerCase() === "medium").length;
    const infoCount = s.findings.filter(
      (f) => f.severity.toLowerCase() === "info" || f.severity.toLowerCase() === "low"
    ).length;

    return {
      id: s.id,
      targetValue: s.target?.value || "Unknown Target",
      targetKind: s.target?.kind || "domain",
      mode: s.mode,
      status: s.status,
      wafFingerprint: s.wafFingerprint || "None Detected",
      createdAt: s.createdAt.toISOString(),
      startedAt: s.startedAt?.toISOString() || null,
      finishedAt: s.finishedAt?.toISOString() || null,
      totalSubdomains: s.totalSubdomains,
      aliveSubdomains: s.aliveSubdomains,
      jsFilesCrawled: s.jsFilesCrawled,
      findingsCount: s.findings.length,
      criticalCount,
      highCount,
      mediumCount,
      infoCount,
    };
  });

  return <ReportsClient initialScans={formattedScans} />;
}
