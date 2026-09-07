import React from "react";
import { notFound } from "next/navigation";
import { prisma } from "@wraithjs/db";
import { getRemediationForCategory } from "@wraithjs/shared";
import { ReportViewerClient } from "./ReportViewerClient";

export const dynamic = "force-dynamic";

export default async function ReportViewerPage(props: {
  params: Promise<{ scanId: string }>;
}) {
  const { scanId } = await props.params;

  const scan = await prisma.scan.findUnique({
    where: { id: scanId },
    include: {
      target: true,
      hosts: {
        include: {
          assets: true,
        },
      },
      findings: {
        where: {
          status: { not: "ignored" }, // Exclude ignored findings per Phase 3
        },
        orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
      },
    },
  });

  if (!scan) {
    notFound();
  }

  // Generate remediation guidance for each category present
  const uniqueCategories = Array.from(new Set(scan.findings.map((f) => f.category)));
  const remediations = uniqueCategories.map((cat) => getRemediationForCategory(cat));

  const formattedScan = {
    id: scan.id,
    targetValue: scan.target?.value || "Unknown Target",
    mode: scan.mode,
    status: scan.status,
    wafFingerprint: scan.wafFingerprint || "None Detected",
    createdAt: scan.createdAt.toISOString(),
    startedAt: scan.startedAt?.toISOString() || null,
    finishedAt: scan.finishedAt?.toISOString() || null,
    totalSubdomains: scan.totalSubdomains,
    aliveSubdomains: scan.aliveSubdomains,
    jsFilesCrawled: scan.jsFilesCrawled,
    aiSummary: scan.aiSummary,
  };

  const formattedFindings = scan.findings.map((f) => ({
    id: f.id,
    category: f.category,
    severity: f.severity,
    confidence: f.confidence,
    redactedValue: f.redactedValue,
    fileLine: f.fileLine,
    rawSnippet: f.rawSnippet,
    status: f.status,
    aiImpact: f.aiImpact,
    aiExploitation: f.aiExploitation,
    aiRemediation: f.aiRemediation,
    aiRank: f.aiRank,
  }));

  const formattedHosts = scan.hosts.map((h) => ({
    id: h.id,
    hostname: h.hostname,
    ip: h.ip || "127.0.0.1",
    wafFingerprint: h.wafFingerprint || "None Detected",
    assets: h.assets.map((a) => ({ id: a.id, url: a.url })),
  }));

  return (
    <ReportViewerClient
      scan={formattedScan}
      findings={formattedFindings}
      remediations={remediations}
      hosts={formattedHosts}
    />
  );
}
