"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  FileText,
  Download,
  Search,
  ExternalLink,
  Shield,
  Clock,
  Globe,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
} from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

export interface ScanReportItem {
  id: string;
  targetValue: string;
  targetKind?: string;
  mode: string;
  status: string;
  wafFingerprint: string;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  totalSubdomains: number;
  aliveSubdomains: number;
  jsFilesCrawled: number;
  findingsCount: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  infoCount: number;
}

interface ReportsClientProps {
  initialScans: ScanReportItem[];
}

export function ReportsClient({ initialScans }: ReportsClientProps) {
  const [search, setSearch] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const filteredScans = initialScans.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return s.targetValue.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
  });

  const handleDownloadPdf = async (scanId: string, targetValue: string) => {
    try {
      setDownloadingId(scanId);
      const res = await fetch(`/api/internal/reports/${scanId}/pdf`);
      if (!res.ok) {
        throw new Error(`Failed to generate PDF: ${res.statusText}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeTarget = targetValue.replace(/[^a-zA-Z0-9.\-_]/g, "_").slice(0, 30);
      a.download = `wraithjs-report-${safeTarget}-${scanId.slice(-6)}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error("PDF download failed:", err);
      alert("Failed to download PDF report. Please try again.");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-5">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
            <FileText className="w-5 h-5 text-accent" />
            Security Reports & PDF Exports
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Download professional audit-grade PDF security reports and inspect remediation guidance.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/scans"
            className="px-3.5 py-1.5 text-xs font-mono font-medium rounded border border-surface-border bg-surface text-slate-300 hover:text-slate-100 hover:border-slate-700 transition"
          >
            Manage Scans
          </Link>
          <Link
            href="/scans/new"
            className="px-3.5 py-1.5 text-xs font-mono font-semibold rounded bg-accent text-slate-950 hover:bg-accent-hover transition shadow-sm"
          >
            + Launch New Scan
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-surface border border-surface-border flex items-center gap-3.5">
          <div className="p-2.5 rounded bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono text-slate-100">{initialScans.length}</div>
            <div className="text-[11px] text-slate-400 uppercase tracking-wider font-mono">Total Reports</div>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border flex items-center gap-3.5">
          <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/20 text-rose-400">
            <AlertOctagon className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono text-rose-400">
              {initialScans.filter((s) => s.criticalCount > 0).length}
            </div>
            <div className="text-[11px] text-slate-400 uppercase tracking-wider font-mono">Critical Audits</div>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border flex items-center gap-3.5">
          <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono text-amber-400">
              {initialScans.filter((s) => s.criticalCount === 0 && s.highCount > 0).length}
            </div>
            <div className="text-[11px] text-slate-400 uppercase tracking-wider font-mono">High Risk Audits</div>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border flex items-center gap-3.5">
          <div className="p-2.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono text-emerald-400">
              {initialScans.filter((s) => s.findingsCount === 0).length}
            </div>
            <div className="text-[11px] text-slate-400 uppercase tracking-wider font-mono">Clean Targets</div>
          </div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex items-center gap-3 p-3 rounded-lg bg-surface border border-surface-border">
        <Search className="w-4 h-4 text-slate-500 ml-1" />
        <input
          type="text"
          placeholder="Filter reports by target domain, IP, or scan ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="bg-transparent border-none text-xs text-slate-200 placeholder-slate-500 focus:outline-none w-full"
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            className="text-xs text-slate-400 hover:text-slate-200 px-2 py-0.5 rounded bg-surface-muted"
          >
            Clear
          </button>
        )}
      </div>

      {/* Reports Grid */}
      {filteredScans.length === 0 ? (
        <div className="p-12 text-center rounded-lg bg-surface border border-surface-border">
          <FileText className="w-8 h-8 text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-300 font-medium">No security reports found</p>
          <p className="text-xs text-slate-500 mt-1">
            {initialScans.length === 0
              ? "Completed scans will automatically generate reports here."
              : "No reports match your current filter query."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredScans.map((scan) => {
            const isDownloading = downloadingId === scan.id;
            const duration =
              scan.startedAt && scan.finishedAt
                ? `${Math.max(1, Math.round((new Date(scan.finishedAt).getTime() - new Date(scan.startedAt).getTime()) / 1000))}s`
                : "N/A";

            let riskLabel = "Clean";
            let riskClass = "bg-emerald-500/10 text-emerald-400 border-emerald-500/30";
            if (scan.criticalCount > 0) {
              riskLabel = "Critical Risk";
              riskClass = "bg-rose-500/10 text-rose-400 border-rose-500/30";
            } else if (scan.highCount > 0) {
              riskLabel = "High Risk";
              riskClass = "bg-orange-500/10 text-orange-400 border-orange-500/30";
            } else if (scan.mediumCount > 0) {
              riskLabel = "Medium Risk";
              riskClass = "bg-amber-500/10 text-amber-400 border-amber-500/30";
            } else if (scan.infoCount > 0) {
              riskLabel = "Info / Low";
              riskClass = "bg-cyan-500/10 text-cyan-400 border-cyan-500/30";
            }

            return (
              <div
                key={scan.id}
                className="p-5 rounded-lg bg-surface border border-surface-border hover:border-slate-700 transition flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span className="text-sm font-semibold font-mono text-slate-100 truncate">
                        {scan.targetValue}
                      </span>
                    </div>
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${riskClass}`}>
                      {riskLabel}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono mb-3">
                    <span className="px-1.5 py-0.5 rounded bg-surface-muted border border-surface-border text-slate-300">
                      Mode: {scan.mode}
                    </span>
                    {scan.wafFingerprint && scan.wafFingerprint !== "None Detected" && (
                      <span className="px-1.5 py-0.5 rounded bg-purple-500/10 border border-purple-500/20 text-purple-300">
                        WAF: {scan.wafFingerprint}
                      </span>
                    )}
                    <span className="flex items-center gap-1 text-slate-500">
                      <Clock className="w-3 h-3" />
                      {new Date(scan.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  {/* Findings breakdown badges */}
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-surface-border/50 text-center text-xs font-mono">
                    <div className="p-1.5 rounded bg-surface-muted">
                      <div className="text-[10px] text-slate-400">Critical</div>
                      <div className={`font-bold ${scan.criticalCount > 0 ? "text-rose-400" : "text-slate-500"}`}>
                        {scan.criticalCount}
                      </div>
                    </div>
                    <div className="p-1.5 rounded bg-surface-muted">
                      <div className="text-[10px] text-slate-400">High</div>
                      <div className={`font-bold ${scan.highCount > 0 ? "text-orange-400" : "text-slate-500"}`}>
                        {scan.highCount}
                      </div>
                    </div>
                    <div className="p-1.5 rounded bg-surface-muted">
                      <div className="text-[10px] text-slate-400">Medium</div>
                      <div className={`font-bold ${scan.mediumCount > 0 ? "text-amber-400" : "text-slate-500"}`}>
                        {scan.mediumCount}
                      </div>
                    </div>
                    <div className="p-1.5 rounded bg-surface-muted">
                      <div className="text-[10px] text-slate-400">Low/Info</div>
                      <div className={`font-bold ${scan.infoCount > 0 ? "text-cyan-400" : "text-slate-500"}`}>
                        {scan.infoCount}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center gap-2 pt-3 border-t border-surface-border">
                  <Link
                    href={`/reports/${scan.id}`}
                    className="flex-1 py-1.5 px-3 text-xs font-mono font-medium rounded border border-surface-border bg-surface-muted text-slate-200 hover:text-slate-100 hover:bg-slate-800 transition flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-cyan-400" />
                    View Report
                  </Link>
                  <button
                    onClick={() => handleDownloadPdf(scan.id, scan.targetValue)}
                    disabled={isDownloading}
                    className="flex-1 py-1.5 px-3 text-xs font-mono font-semibold rounded bg-accent text-slate-950 hover:bg-accent-hover disabled:opacity-50 transition flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        Download PDF
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
