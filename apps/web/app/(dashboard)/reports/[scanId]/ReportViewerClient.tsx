"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  FileText,
  Download,
  ArrowLeft,
  Shield,
  Clock,
  Globe,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  ExternalLink,
  Code2,
  Layers,
  Info,
  Bot,
  Sparkles,
  Ghost,
} from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RedactedValue } from "@/components/ui/RedactedValue";
import type { RemediationGuide } from "@wraithjs/shared";

export interface ReportViewerFinding {
  id: string;
  category: string;
  severity: string;
  confidence: string;
  redactedValue: string;
  fileLine?: string | null;
  rawSnippet?: string | null;
  status: string;
  aiImpact?: string | null;
  aiExploitation?: string | null;
  aiRemediation?: string | null;
  aiRank?: number | null;
}

export interface ReportViewerProps {
  scan: {
    id: string;
    targetValue: string;
    mode: string;
    status: string;
    wafFingerprint: string;
    createdAt: string;
    startedAt?: string | null;
    finishedAt?: string | null;
    totalSubdomains: number;
    aliveSubdomains: number;
    jsFilesCrawled: number;
    aiSummary?: string | null;
  };
  findings: ReportViewerFinding[];
  remediations: RemediationGuide[];
  hosts: Array<{
    id: string;
    hostname: string;
    ip: string;
    wafFingerprint: string;
    assets: Array<{ id: string; url: string }>;
  }>;
}

export function ReportViewerClient({ scan, findings, remediations, hosts }: ReportViewerProps) {
  const [isDownloading, setIsDownloading] = useState(false);

  const criticalCount = findings.filter((f) => f.severity.toLowerCase() === "critical").length;
  const highCount = findings.filter((f) => f.severity.toLowerCase() === "high").length;
  const mediumCount = findings.filter((f) => f.severity.toLowerCase() === "medium").length;
  const infoCount = findings.filter(
    (f) => f.severity.toLowerCase() === "info" || f.severity.toLowerCase() === "low"
  ).length;

  let overallRisk = "Clean";
  let overallColor = "text-emerald-400 border-emerald-500/30 bg-emerald-500/10";
  if (criticalCount > 0) {
    overallRisk = "Critical Risk";
    overallColor = "text-rose-400 border-rose-500/30 bg-rose-500/10";
  } else if (highCount > 0) {
    overallRisk = "High Risk";
    overallColor = "text-orange-400 border-orange-500/30 bg-orange-500/10";
  } else if (mediumCount > 0) {
    overallRisk = "Medium Risk";
    overallColor = "text-amber-400 border-amber-500/30 bg-amber-500/10";
  } else if (infoCount > 0) {
    overallRisk = "Informational";
    overallColor = "text-cyan-400 border-cyan-500/30 bg-cyan-500/10";
  }

  const duration =
    scan.startedAt && scan.finishedAt
      ? `${Math.max(1, Math.round((new Date(scan.finishedAt).getTime() - new Date(scan.startedAt).getTime()) / 1000))}s`
      : "N/A";

  const handleDownloadPdf = async () => {
    try {
      setIsDownloading(true);
      const res = await fetch(`/api/internal/reports/${scan.id}/pdf`);
      if (!res.ok) {
        throw new Error(`PDF generation failed: ${res.statusText}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeTarget = scan.targetValue.replace(/[^a-zA-Z0-9.\-_]/g, "_").slice(0, 30);
      a.download = `wraithjs-security-report-${safeTarget}-${scan.id.slice(-6)}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error("PDF export error:", err);
      alert("Failed to export PDF report. Please check server logs.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleReveal = async (findingId: string): Promise<string> => {
    const res = await fetch(`/api/internal/findings/${findingId}/reveal`, {
      method: "POST",
    });
    if (!res.ok) {
      throw new Error("Failed to reveal secret value");
    }
    const data = await res.json();
    return data.revealed;
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-4">
        <div className="flex items-center gap-3">
          <Link
            href="/reports"
            className="p-1.5 rounded border border-surface-border bg-surface text-slate-400 hover:text-slate-200 transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-slate-100 flex items-center gap-2 font-mono">
              <FileText className="w-5 h-5 text-accent" />
              Security Audit Report
            </h1>
            <p className="text-xs text-slate-400 font-mono">Report ID: {scan.id}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href={`/scans/${scan.id}`}
            className="px-3.5 py-1.5 text-xs font-mono font-medium rounded border border-surface-border bg-surface text-slate-300 hover:text-slate-100 transition flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Scan Details
          </Link>
          <button
            onClick={handleDownloadPdf}
            disabled={isDownloading}
            className="px-4 py-1.5 text-xs font-mono font-semibold rounded bg-accent text-slate-950 hover:bg-accent-hover disabled:opacity-50 transition flex items-center gap-2 shadow-sm"
          >
            {isDownloading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Generating PDF...
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Download PDF Report
              </>
            )}
          </button>
        </div>
      </div>

      {/* Target Assessment Card */}
      <div className="p-5 rounded-lg bg-surface border border-surface-border space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">Assessment Target</div>
            <div className="text-lg font-bold font-mono text-cyan-400 break-all">{scan.targetValue}</div>
          </div>
          <span className={`text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded border ${overallColor}`}>
            {overallRisk}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-surface-border/60 text-xs font-mono text-slate-300">
          <div>
            <span className="text-slate-500">Status: </span>
            <span className="uppercase text-slate-200">{scan.status}</span>
          </div>
          <div>
            <span className="text-slate-500">Mode: </span>
            <span className="capitalize text-slate-200">{scan.mode}</span>
          </div>
          {scan.wafFingerprint && scan.wafFingerprint !== "None Detected" && (
            <div>
              <span className="text-slate-500">WAF/CDN: </span>
              <span className="text-purple-400 font-semibold">{scan.wafFingerprint}</span>
            </div>
          )}
          <div>
            <span className="text-slate-500">Duration: </span>
            <span>{duration}</span>
          </div>
          <div>
            <span className="text-slate-500">Audited At: </span>
            <span>{new Date(scan.createdAt).toUTCString()}</span>
          </div>
        </div>
      </div>

      {/* Executive Summary Counters */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono">
        <div className="p-4 rounded-lg bg-surface border border-surface-border text-center">
          <div className="text-2xl font-bold text-rose-400">{criticalCount}</div>
          <div className="text-[11px] text-slate-400 uppercase tracking-wider mt-0.5">Critical Risk</div>
        </div>
        <div className="p-4 rounded-lg bg-surface border border-surface-border text-center">
          <div className="text-2xl font-bold text-orange-400">{highCount}</div>
          <div className="text-[11px] text-slate-400 uppercase tracking-wider mt-0.5">High Risk</div>
        </div>
        <div className="p-4 rounded-lg bg-surface border border-surface-border text-center">
          <div className="text-2xl font-bold text-amber-400">{mediumCount}</div>
          <div className="text-[11px] text-slate-400 uppercase tracking-wider mt-0.5">Medium Risk</div>
        </div>
        <div className="p-4 rounded-lg bg-surface border border-surface-border text-center">
          <div className="text-2xl font-bold text-cyan-400">{infoCount}</div>
          <div className="text-[11px] text-slate-400 uppercase tracking-wider mt-0.5">Low / Info</div>
        </div>
      </div>

      {/* Findings Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-mono flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-400" />
            Active Security Findings ({findings.length})
          </h2>
          <span className="text-[11px] font-mono text-slate-400">
            Masked per Hard Gate Rule #4 &bull; Ignored items excluded
          </span>
        </div>

        {findings.length === 0 ? (
          <div className="p-8 text-center rounded-lg bg-surface border border-surface-border text-xs text-emerald-400 font-mono">
            ✓ Clean Assessment: No exposed secrets or privileged endpoints discovered.
          </div>
        ) : (
          <div className="rounded-lg bg-surface border border-surface-border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-surface-muted border-b border-surface-border text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-4">Severity</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Evidence (Redacted)</th>
                    <th className="py-2.5 px-4">Source Location</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {findings.map((finding) => (
                    <tr key={finding.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4">
                        <SeverityBadge severity={finding.severity as any} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-200">{finding.category}</div>
                        <div className="text-[10px] text-slate-500">Conf: {finding.confidence}</div>
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <RedactedValue
                          redacted={finding.redactedValue}
                          onRevealRequest={() => handleReveal(finding.id)}
                        />
                        {finding.rawSnippet && (
                          <div className="mt-2 p-2 rounded bg-black/40 border border-surface-border text-[11px] text-cyan-300 font-mono overflow-x-auto whitespace-pre">
                            {finding.rawSnippet}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-400">
                        <div className="text-slate-300 break-all">{finding.fileLine || "Root Script"}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Application Map (Role-Based Access Inventory - Rule #22) */}
      {findings.some((f) => f.category === "application-map") && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-mono flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              Application Map (Role-Based Access Inventory)
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/40 text-cyan-400 border border-cyan-500/30">
              Rule #22 Inventory Only
            </span>
          </div>

          <div className="p-4 rounded-xl bg-surface border border-cyan-950/60 font-mono text-xs text-slate-300 space-y-1">
            <div className="font-bold text-cyan-400">Hard Gate Rule #22 Notice:</div>
            <p className="text-[11px] text-slate-400">
              Endpoints replayed across supplied role credentials for manual authorization review. WraithJS does not claim automated access-control vulnerability verdicts.
            </p>
          </div>

          <div className="rounded-xl bg-surface border border-surface-border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-surface-border bg-surface-elevated/40 text-slate-400 text-[11px]">
                    <th className="py-2.5 px-4">Area</th>
                    <th className="py-2.5 px-4">Endpoint Route</th>
                    <th className="py-2.5 px-4">Reachable Under Roles</th>
                    <th className="py-2.5 px-4">Blocked Roles</th>
                    <th className="py-2.5 px-4">Shape Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {findings
                    .filter((f) => f.category === "application-map")
                    .map((f) => {
                      let meta: any = {};
                      try {
                        meta = JSON.parse(f.rawSnippet || "{}");
                      } catch {}
                      const area = meta.area || "root";
                      const ep = meta.endpoint || f.fileLine || f.redactedValue;
                      const reachable: string[] = meta.rolesReachable || [];
                      const blocked: string[] = meta.rolesBlocked || [];
                      const shapeDiffers: boolean = Boolean(meta.shapeDiffers);

                      return (
                        <tr key={f.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-cyan-300 border border-slate-700 uppercase">
                              {area}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-200">
                            {ep}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1">
                              {reachable.length > 0 ? (
                                reachable.map((r) => (
                                  <span
                                    key={r}
                                    className="px-2 py-0.5 rounded text-[10px] bg-emerald-950/40 text-emerald-400 border border-emerald-500/30 font-bold"
                                  >
                                    ✓ {r}
                                  </span>
                                ))
                              ) : (
                                <span className="text-slate-500 text-[11px]">None</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1">
                              {blocked.length > 0 ? (
                                blocked.map((r) => (
                                  <span
                                    key={r}
                                    className="px-2 py-0.5 rounded text-[10px] bg-slate-900 text-slate-400 border border-slate-700"
                                  >
                                    ✗ {r}
                                  </span>
                                ))
                              ) : (
                                <span className="text-slate-500 text-[11px]">None</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {shapeDiffers ? (
                              <span className="text-amber-400 text-[10px] font-bold">Differs across roles</span>
                            ) : (
                              <span className="text-slate-500 text-[10px]">Identical</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* AI Security Intelligence & Ghost Triage Section */}
      {(scan.aiSummary || findings.some((f) => f.aiImpact)) && (
        <div className="space-y-4">
          <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-mono flex items-center gap-2">
            <Bot className="w-4 h-4 text-cyan-400" />
            AI Security Intelligence &amp; Ghost Triage
          </h2>

          {/* Ghost AI Executive Triage Summary */}
          {scan.aiSummary && (
            <div className="p-5 rounded-xl bg-purple-950/20 border border-purple-500/30 space-y-2">
              <div className="flex items-center gap-2 text-purple-300 font-mono text-xs font-bold uppercase tracking-wider">
                <Ghost className="w-4 h-4 text-purple-400" />
                Ghost AI Executive Triage Summary
              </div>
              <p className="text-xs text-slate-200 font-mono leading-relaxed whitespace-pre-wrap">
                {scan.aiSummary}
              </p>
            </div>
          )}

          {/* Per-Finding AI Analysis Cards */}
          {findings.some((f) => f.aiImpact) && (
            <div className="grid grid-cols-1 gap-4">
              {findings
                .filter((f) => f.aiImpact)
                .map((f) => (
                  <div
                    key={f.id}
                    className="p-5 rounded-xl bg-surface border border-cyan-950/60 hover:border-cyan-500/30 transition-colors space-y-3 font-mono text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={f.severity} />
                        <span className="font-bold text-slate-200">{f.category}</span>
                        <span className="text-[11px] text-slate-500">[{f.fileLine || "Root Asset"}]</span>
                      </div>
                      {f.aiRank && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 border border-purple-500/30">
                          Priority #{f.aiRank}
                        </span>
                      )}
                    </div>

                    <div className="space-y-2 pt-1 text-slate-300">
                      <div>
                        <span className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider block mb-0.5">
                          Plain-Language Impact:
                        </span>
                        <p className="leading-relaxed">{f.aiImpact}</p>
                      </div>

                      {f.aiExploitation && (
                        <div>
                          <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block mb-0.5">
                            Plausible Exploitation Scenario:
                          </span>
                          <p className="leading-relaxed">{f.aiExploitation}</p>
                        </div>
                      )}

                      {f.aiRemediation && (
                        <div>
                          <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block mb-0.5">
                            Remediation Steps:
                          </span>
                          <p className="leading-relaxed whitespace-pre-wrap">{f.aiRemediation}</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Remediation Section */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-mono flex items-center gap-2">
          <Code2 className="w-4 h-4 text-accent" />
          Remediation Guidance
        </h2>

        {remediations.length === 0 ? (
          <div className="p-5 rounded-lg bg-surface border border-surface-border text-xs text-slate-400">
            No remediation steps required for clean scan baseline.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {remediations.map((rem) => (
              <div key={rem.category} className="p-5 rounded-lg bg-surface border border-surface-border space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-100 text-sm font-mono flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-accent" />
                    {rem.title}
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-muted border border-surface-border text-slate-400">
                    {rem.category}
                  </span>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  <strong className="text-rose-400">Security Impact: </strong>
                  {rem.impact}
                </p>

                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-mono uppercase text-slate-400">Recommended Steps:</div>
                  <ol className="list-decimal list-inside space-y-1 text-xs text-slate-300">
                    {rem.steps.map((step, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Attack Surface Summary */}
      <div className="p-5 rounded-lg bg-surface border border-surface-border space-y-3">
        <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider font-mono flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-400" />
          Reconnaissance & Discovered Assets
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="p-3.5 rounded bg-surface-muted border border-surface-border space-y-1.5">
            <div className="text-slate-400 font-semibold uppercase text-[10px]">Infrastructure</div>
            <div>
              <span className="text-slate-500">Candidate Subdomains: </span>
              <span className="text-slate-200">{scan.totalSubdomains}</span>
            </div>
            <div>
              <span className="text-slate-500">Live Responsive Hosts: </span>
              <span className="text-slate-200">{scan.aliveSubdomains}</span>
            </div>
            <div>
              <span className="text-slate-500">JS Files Crawled: </span>
              <span className="text-slate-200">{scan.jsFilesCrawled}</span>
            </div>
          </div>

          <div className="p-3.5 rounded bg-surface-muted border border-surface-border space-y-1.5">
            <div className="text-slate-400 font-semibold uppercase text-[10px]">Live Endpoints ({hosts.length})</div>
            <ul className="space-y-1 max-h-32 overflow-y-auto pr-1">
              {hosts.map((h) => (
                <li key={h.id} className="text-slate-300 truncate">
                  {h.hostname} ({h.ip}) {h.wafFingerprint !== "None Detected" && `[${h.wafFingerprint}]`}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
