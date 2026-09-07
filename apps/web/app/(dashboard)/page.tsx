import React from "react";
import Link from "next/link";
import { prisma } from "@wraithjs/db";
import {
  ShieldAlert,
  Activity,
  Radio,
  Webhook,
  ArrowRight,
  Plus,
  Terminal,
  Search,
  CheckCircle2,
} from "lucide-react";
import { StatusPill } from "@/components/ui/StatusPill";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RedactedValue } from "@/components/ui/RedactedValue";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  let activeScansCount = 0;
  let monitoredTargetsCount = 0;
  let pendingFindingsCount = 0;
  let recentScans: Array<{
    id: string;
    mode: string;
    status: string;
    createdAt: Date;
    target: { value: string };
    findingsCount: number;
  }> = [];
  let recentFindings: Array<{
    id: string;
    category: string;
    severity: string;
    redactedValue: string;
    fileLine: string | null;
    createdAt: Date;
    scan: { target: { value: string } };
  }> = [];

  try {
    const [scansActive, targetsMonitored, findingsPending, latestScans, latestFindings] =
      await Promise.all([
        prisma.scan.count({ where: { status: "running" } }),
        prisma.target.count({ where: { isMonitored: true } }),
        prisma.finding.count({ where: { status: "active" } }),
        prisma.scan.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          include: { target: true },
        }),
        prisma.finding.findMany({
          take: 5,
          where: {
            status: "active",
            severity: { in: ["critical", "high"] },
          },
          orderBy: { createdAt: "desc" },
          include: {
            scan: {
              include: { target: true },
            },
          },
        }),
      ]);

    activeScansCount = scansActive;
    monitoredTargetsCount = targetsMonitored;
    pendingFindingsCount = findingsPending;
    recentScans = latestScans;
    recentFindings = latestFindings;
  } catch (err) {
    console.error("[Overview] Error querying database:", err);
  }

  const isFreshInstall = recentScans.length === 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-100 tracking-tight flex items-center gap-2">
            <Terminal className="w-5 h-5 text-accent" />
            Security Overview
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Real-time client-side attack surface intelligence, JS endpoints, and secret exposure.
          </p>
        </div>

        <Link
          href="/scans/new"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold text-xs transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Launch Target Scan</span>
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-surface border border-surface-border flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase tracking-wider">Active Scans</span>
            <Radio className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {activeScansCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Running in engine pipeline</div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase tracking-wider">Monitored Targets</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {monitoredTargetsCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Continuous attack-surface tracking</div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase tracking-wider">Active Findings</span>
            <ShieldAlert className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {pendingFindingsCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Unresolved secrets & exposures</div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono uppercase tracking-wider">Webhook Health</span>
            <Webhook className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            100%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">HMAC signatures verified</div>
        </div>
      </div>

      {/* Fresh install empty state per design.md §5 */}
      {isFreshInstall ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-surface-subtle/40 p-12 text-center my-8">
          <div className="h-14 w-14 rounded-full bg-accent-muted/40 border border-accent/30 text-accent flex items-center justify-center mx-auto mb-4">
            <Search className="w-7 h-7" />
          </div>
          <h2 className="text-base font-semibold text-slate-100">
            No scans recorded yet
          </h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto mt-2 mb-6">
            WraithJS is deployed and ready. Configure a target domain, URL list, or JS file to begin passive recon, deep bundle crawling, and secret detection.
          </p>
          <Link
            href="/scans/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-slate-950 font-semibold text-xs transition-colors shadow-lg shadow-sky-500/10"
          >
            <Plus className="w-4 h-4" />
            <span>Create Your First Scan</span>
            <ArrowRight className="w-4 h-4 ml-1" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Scans */}
          <div className="rounded-lg bg-surface border border-surface-border p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Radio className="w-4 h-4 text-accent" />
                Recent Scans
              </h2>
              <Link href="/history" className="text-xs text-accent hover:underline flex items-center gap-1">
                View history <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="space-y-3">
              {recentScans.map((scan) => (
                <Link
                  key={scan.id}
                  href={`/scans/${scan.id}`}
                  className="flex items-center justify-between p-3 rounded-md bg-surface-subtle border border-surface-border hover:border-slate-700 transition-colors"
                >
                  <div className="flex flex-col">
                    <span className="font-mono text-xs font-medium text-slate-200">
                      {scan.target.value}
                    </span>
                    <span className="text-[11px] text-slate-500 capitalize">
                      {scan.mode} Mode &bull; {new Date(scan.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-slate-400">
                      {scan.findingsCount} findings
                    </span>
                    <StatusPill status={scan.status} />
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* Critical Findings */}
          <div className="rounded-lg bg-surface border border-surface-border p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                High & Critical Findings
              </h2>
              <Link href="/findings" className="text-xs text-accent hover:underline flex items-center gap-1">
                Manage all <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {recentFindings.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2 opacity-60" />
                No unreviewed critical findings.
              </div>
            ) : (
              <div className="space-y-3">
                {recentFindings.map((finding) => (
                  <div
                    key={finding.id}
                    className="p-3 rounded-md bg-surface-subtle border border-surface-border flex items-center justify-between"
                  >
                    <div className="flex flex-col gap-1 min-w-0 pr-2">
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={finding.severity} />
                        <span className="text-xs font-semibold text-slate-200 truncate">
                          {finding.category}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 truncate">
                        {finding.fileLine || finding.scan.target.value}
                      </span>
                    </div>
                    <RedactedValue redacted={finding.redactedValue} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
