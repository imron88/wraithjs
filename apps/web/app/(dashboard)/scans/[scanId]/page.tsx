import React from "react";
import { notFound } from "next/navigation";
import { prisma } from "@wraithjs/db";
import { ScanDetailClient } from "./ScanDetailClient";

export const dynamic = "force-dynamic";

export default async function ScanDetailPage(props: {
  params: Promise<{ scanId: string }>;
}) {
  const { scanId } = await props.params;

  const scan = await prisma.scan.findUnique({
    where: { id: scanId },
    include: {
      target: true,
      findings: {
        orderBy: { createdAt: "desc" },
        take: 50,
      },
      events: {
        orderBy: { ts: "asc" },
      },
    },
  });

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
    aliveSubdomains: scan.aliveSubdomains,
    jsFilesCrawled: scan.jsFilesCrawled,
    findingsCount: scan.findingsCount,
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
    createdAt: f.createdAt.toISOString(),
  }));

  return (
    <ScanDetailClient
      initialScan={serializedScan}
      initialEvents={serializedEvents}
      initialFindings={serializedFindings}
    />
  );
}
