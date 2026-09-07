import React from "react";
import { prisma } from "@wraithjs/db";
import { FindingsClient } from "./FindingsClient";

export const dynamic = "force-dynamic";

export default async function FindingsPage() {
  const [
    totalCount,
    activeCount,
    ignoredCount,
    criticalCount,
    highCount,
    mediumCount,
    lowCount,
    initialFindingsRaw,
  ] = await Promise.all([
    prisma.finding.count(),
    prisma.finding.count({ where: { status: "active" } }),
    prisma.finding.count({ where: { status: "ignored" } }),
    prisma.finding.count({ where: { status: "active", severity: "critical" } }),
    prisma.finding.count({ where: { status: "active", severity: "high" } }),
    prisma.finding.count({ where: { status: "active", severity: "medium" } }),
    prisma.finding.count({ where: { status: "active", severity: "low" } }),
    prisma.finding.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        category: true,
        severity: true,
        confidence: true,
        redactedValue: true,
        fileLine: true,
        rawSnippet: true,
        status: true,
        ignoreReason: true,
        ignoredAt: true,
        createdAt: true,
        scan: {
          select: {
            id: true,
            target: {
              select: {
                value: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const serializedFindings = initialFindingsRaw.map((f) => ({
    id: f.id,
    category: f.category,
    severity: f.severity,
    confidence: f.confidence,
    redactedValue: f.redactedValue,
    fileLine: f.fileLine,
    rawSnippet: f.rawSnippet,
    status: f.status,
    ignoreReason: f.ignoreReason,
    ignoredAt: f.ignoredAt ? f.ignoredAt.toISOString() : null,
    createdAt: f.createdAt.toISOString(),
    scan: f.scan
      ? {
          id: f.scan.id,
          target: f.scan.target
            ? {
                value: f.scan.target.value,
              }
            : undefined,
        }
      : undefined,
  }));

  const counts = {
    total: totalCount,
    active: activeCount,
    ignored: ignoredCount,
    critical: criticalCount,
    high: highCount,
    medium: mediumCount,
    low: lowCount,
  };

  return (
    <FindingsClient
      initialFindings={serializedFindings}
      initialCounts={counts}
    />
  );
}
