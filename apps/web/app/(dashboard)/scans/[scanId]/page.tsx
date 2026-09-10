import React from "react";
import { notFound } from "next/navigation";
import { prisma } from "@wraithjs/db";
import { ScanDetailClient } from "./ScanDetailClient";

export const dynamic = "force-dynamic";

export default async function ScanDetailPage(props: {
  params: Promise<{ scanId: string }>;
}) {
  const { scanId } = await props.params;

  const [scan, liveAssetCount, liveFindingCount, liveHostCount] = await Promise.all([
    prisma.scan.findUnique({
      where: { id: scanId },
      include: {
        target: true,
        findings: {
          orderBy: { createdAt: "desc" },
          take: 200,
        },
        events: {
          orderBy: { ts: "asc" },
        },
      },
    }),
    prisma.asset.count({ where: { host: { scanId } } }).catch(() => 0),
    prisma.finding.count({ where: { scanId } }).catch(() => 0),
    prisma.host.count({ where: { scanId, alive: true } }).catch(() => 0),
  ]);

  if (!scan) {
    notFound();
  }

  // Serialize records for client
  const serializedScan = {
    id: scan.id,
    targetId: scan.targetId,
    mode: scan.mode,
    status: scan.status,
    startedAt: scan.startedAt ? scan.startedAt.toISOString() : null,
    finishedAt: scan.finishedAt ? scan.finishedAt.toISOString() : null,
    wafFingerprint: scan.wafFingerprint,
    totalSubdomains: scan.totalSubdomains,
    aliveSubdomains: Math.max(scan.aliveSubdomains, liveHostCount),
    jsFilesCrawled: Math.max(scan.jsFilesCrawled, liveAssetCount),
    findingsCount: Math.max(scan.findingsCount, liveFindingCount),
    error: scan.error,
    target: {
      id: scan.target.id,
      value: scan.target.value,
      kind: scan.target.kind,
      ports: scan.target.ports,
      ipv6Enabled: scan.target.ipv6Enabled,
    },
  };

  const serializedEvents = scan.events.map((e) => ({
    id: e.id,
    ts: e.ts.toISOString(),
    message: e.message,
    level: e.level,
    step: e.step,
  }));

  const serializedFindings = scan.findings.map((f) => ({
    id: f.id,
    category: f.category,
    severity: f.severity,
    confidence: f.confidence,
    redactedValue: f.redactedValue,
    fileLine: f.fileLine,
    rawSnippet: f.rawSnippet,
    metadata: f.metadata,
    status: f.status,
    ignoreReason: f.ignoreReason,
    ignoredAt: f.ignoredAt ? f.ignoredAt.toISOString() : null,
    aiImpact: f.aiImpact,
    aiExploitation: f.aiExploitation,
    aiRemediation: f.aiRemediation,
    aiRank: f.aiRank,
    createdAt: f.createdAt.toISOString(),
    scan: {
      id: scan.id,
      target: {
        value: scan.target.value,
      },
    },
  }));

  return (
    <ScanDetailClient
      initialScan={serializedScan}
      initialEvents={serializedEvents}
      initialFindings={serializedFindings}
    />
  );
}
