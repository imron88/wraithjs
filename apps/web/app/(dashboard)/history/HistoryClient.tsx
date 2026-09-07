"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  History,
  GitCompare,
  ExternalLink,
  Search,
  Globe,
  Clock,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Play,
  Filter,
  RefreshCw,
  Layers,
  ChevronRight,
  TrendingUp,
} from "lucide-react";
import { StatusPill } from "@/components/ui/StatusPill";
import { DiffModal } from "@/components/history/DiffModal";

interface ScanDelta {
  newCount: number;
  resolvedCount: number;
  unchangedCount: number;
  totalCurrent: number;
  totalPrevious: number;
}

interface ScanHistoryItem {
  id: string;
  targetId: string;
  targetValue: string;
  mode: string;
  status: string;
  wafFingerprint?: string | null;
  totalSubdomains: number;
  aliveSubdomains: number;
  jsFilesCrawled: number;
  findingsCount: number;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt: string;
  durationSeconds?: number | null;
  isBaseline: boolean;
  previousScanId?: string | null;
  previousScanDate?: string | null;
  delta: ScanDelta;
}

interface TargetGroup {
  id: string;
  value: string;
  kind: string;
  totalScans: number;
  lastScannedAt?: string | null;
  scans: ScanHistoryItem[];
}

interface HistoryResponse {
  summary: {
    totalScans: number;
    totalTargets: number;
    scansWithNewFindings: number;
    totalResolvedFindings: number;
  };
  targets: TargetGroup[];
  timeline: ScanHistoryItem[];
}

export function HistoryClient() {
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState<string>("");
  const [selectedTarget, setSelectedTarget] = useState<string>("all");
  const [selectedMode, setSelectedMode] = useState<string>("all");

  // Diff inspection modal state
  const [inspectScanId, setInspectScanId] = useState<string | null>(null);
  const [inspectTargetValue, setInspectTargetValue] = useState<string>("");

  const fetchHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/internal/history");
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: Failed to fetch history`);
      }
      const json: HistoryResponse = await res.json();
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load history data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const filteredTargets = useMemo(() => {
    if (!data) return [];
    return data.targets
      .filter((t) => {
        if (selectedTarget !== "all" && t.id !== selectedTarget) {
          return false;
        }
        if (search && !t.value.toLowerCase().includes(search.toLowerCase())) {
          return false;
        }
        return true;
      })
      .map((t) => {
        // Filter scans within target by mode
        if (selectedMode === "all") return t;
        return {
          ...t,
          scans: t.scans.filter((s) => s.mode.toLowerCase() === selectedMode.toLowerCase()),
        };
      })
      .filter((t) => t.scans.length > 0);
  }, [data, search, selectedTarget, selectedMode]);

  const openDiff = (scanId: string, targetValue: string) => {
    setInspectScanId(scanId);
    setInspectTargetValue(targetValue);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-neutral-100 flex items-center gap-2">
            <History className="w-5 h-5 text-cyan-400" />
            Scan History & Regression Center
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Track chronological scan evolutions, verify baseline diffs, and audit newly introduced or resolved secrets per target.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchHistory}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-neutral-800 bg-neutral-900/60 hover:bg-neutral-800 text-neutral-300 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
            Refresh
          </button>
          <Link
            href="/scans/new"
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-cyan-500 hover:bg-cyan-400 text-neutral-950 transition-colors font-mono"
          >
            <Play className="w-3.5 h-3.5" />
            New Scan
          </Link>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-neutral-900/40 border border-neutral-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs text-neutral-400 font-medium">Total Scans Conducted</span>
            <History className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-neutral-100 mt-2">
            {data?.summary.totalScans ?? "-"}
          </div>
          <span className="text-[11px] text-neutral-500 font-mono mt-1 block">
            Across {data?.summary.totalTargets ?? 0} targets
          </span>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900/40 border border-neutral-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs text-neutral-400 font-medium">Targets Monitored</span>
            <Globe className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-neutral-100 mt-2">
            {data?.summary.totalTargets ?? "-"}
          </div>
          <span className="text-[11px] text-neutral-500 font-mono mt-1 block">
            Active audit scopes
          </span>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900/40 border border-neutral-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs text-neutral-400 font-medium">New Attack Surface Runs</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-rose-400 mt-2">
            {data?.summary.scansWithNewFindings ?? "-"}
          </div>
          <span className="text-[11px] text-neutral-500 font-mono mt-1 block">
            Scans with net-new findings (+N)
          </span>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900/40 border border-neutral-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs text-neutral-400 font-medium">Resolved Findings</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {data?.summary.totalResolvedFindings ?? "-"}
          </div>
          <span className="text-[11px] text-neutral-500 font-mono mt-1 block">
            Remediated since previous runs (-M)
          </span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-3.5 rounded-xl bg-neutral-900/40 border border-neutral-800/80 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search target hostname or IP..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg bg-neutral-950 border border-neutral-800 text-neutral-200 placeholder:text-neutral-500 focus:outline-none focus:border-cyan-500 font-mono"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-neutral-500" />
          <select
            value={selectedTarget}
            onChange={(e) => setSelectedTarget(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg bg-neutral-950 border border-neutral-800 text-neutral-300 focus:outline-none focus:border-cyan-500 font-mono"
          >
            <option value="all">All Targets ({data?.targets.length || 0})</option>
            {data?.targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.value} ({t.totalScans} scans)
              </option>
            ))}
          </select>

          <select
            value={selectedMode}
            onChange={(e) => setSelectedMode(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg bg-neutral-950 border border-neutral-800 text-neutral-300 focus:outline-none focus:border-cyan-500 font-mono"
          >
            <option value="all">All Modes</option>
            <option value="domain">Domain Recon</option>
            <option value="deep">Deep Scan</option>
            <option value="smart">Smart Scan</option>
          </select>
        </div>
      </div>

      {/* Main Content: Grouped Target Timelines */}
      {loading && !data ? (
        <div className="p-16 text-center text-neutral-500 font-mono text-xs flex flex-col items-center gap-2">
          <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
          Loading scan history timelines...
        </div>
      ) : error ? (
        <div className="p-8 rounded-xl bg-rose-950/20 border border-rose-900/40 text-center text-rose-400 text-xs font-mono">
          {error}
        </div>
      ) : filteredTargets.length === 0 ? (
        <div className="p-16 rounded-xl bg-neutral-900/30 border border-neutral-800 text-center flex flex-col items-center gap-3">
          <Layers className="w-8 h-8 text-neutral-600" />
          <div className="text-sm text-neutral-300 font-semibold">No Scan History Found</div>
          <p className="text-xs text-neutral-500 max-w-sm">
            Launch a scan to initialize baseline tracking and begin measuring attack surface regression.
          </p>
          <Link
            href="/scans/new"
            className="mt-2 px-4 py-2 text-xs font-medium rounded-lg bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-mono"
          >
            Run First Scan
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredTargets.map((group) => (
            <div
              key={group.id}
              className="rounded-xl border border-neutral-800/80 bg-neutral-900/30 overflow-hidden"
            >
              {/* Target Header Bar */}
              <div className="px-5 py-3.5 bg-neutral-900/60 border-b border-neutral-800/80 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-1.5 rounded-md bg-cyan-950/50 border border-cyan-800/40 text-cyan-400">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-sm font-semibold text-neutral-100 font-mono">
                      {group.value}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] text-neutral-400 mt-0.5 font-mono">
                      <span className="capitalize">{group.kind}</span>
                      <span>•</span>
                      <span>{group.totalScans} scan(s) recorded</span>
                      {group.lastScannedAt && (
                        <>
                          <span>•</span>
                          <span>Last scan: {new Date(group.lastScannedAt).toLocaleDateString()}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <Link
                  href={`/scans/new?target=${encodeURIComponent(group.value)}`}
                  className="px-2.5 py-1 text-[11px] font-mono rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700/60 flex items-center gap-1 transition-colors"
                >
                  <Play className="w-3 h-3 text-cyan-400" />
                  Re-Scan Target
                </Link>
              </div>

              {/* Scans Timeline for Target */}
              <div className="p-4 space-y-3">
                {group.scans.map((scan, idx) => {
                  const isLatest = idx === 0;

                  return (
                    <div
                      key={scan.id}
                      className={`p-3.5 rounded-lg border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                        isLatest
                          ? "bg-neutral-900/50 border-neutral-700/60 shadow-sm"
                          : "bg-neutral-950/40 border-neutral-800/60 hover:border-neutral-700/60"
                      }`}
                    >
                      {/* Left: Scan details */}
                      <div className="flex items-start md:items-center gap-3">
                        <div className="flex flex-col items-center">
                          <div
                            className={`w-2.5 h-2.5 rounded-full ${
                              scan.status === "completed"
                                ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.4)]"
                                : scan.status === "running"
                                ? "bg-cyan-400 animate-pulse"
                                : "bg-neutral-500"
                            }`}
                          />
                        </div>

                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-neutral-200">
                              {scan.id}
                            </span>
                            <StatusPill status={scan.status} />
                            <span className="px-1.5 py-0.5 rounded bg-neutral-800/80 border border-neutral-700/40 text-neutral-400 font-mono text-[10px] uppercase">
                              {scan.mode} Scan
                            </span>
                            {isLatest && (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-950/60 border border-cyan-800/50 text-cyan-400 font-mono text-[10px]">
                                Latest
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 text-[11px] text-neutral-500 font-mono mt-1 flex-wrap">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {new Date(scan.createdAt).toLocaleString()}
                            </span>
                            {scan.durationSeconds && (
                              <>
                                <span>•</span>
                                <span>Duration: {scan.durationSeconds}s</span>
                              </>
                            )}
                            <span>•</span>
                            <span className="text-neutral-300">
                              {scan.findingsCount} finding(s)
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Diff indicator + Actions */}
                      <div className="flex items-center gap-3 self-end md:self-center">
                        {/* Diff Indicator Badge */}
                        {scan.isBaseline ? (
                          <span className="px-2.5 py-1 rounded bg-blue-950/40 border border-blue-800/40 text-blue-400 text-xs font-mono font-medium">
                            Initial Baseline ({scan.delta.newCount} findings)
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            {scan.delta.newCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-rose-950/50 border border-rose-800/40 text-rose-400 text-xs font-mono font-semibold">
                                +{scan.delta.newCount} New
                              </span>
                            )}
                            {scan.delta.resolvedCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-emerald-950/50 border border-emerald-800/40 text-emerald-400 text-xs font-mono font-semibold">
                                -{scan.delta.resolvedCount} Resolved
                              </span>
                            )}
                            {scan.delta.newCount === 0 && scan.delta.resolvedCount === 0 && (
                              <span className="px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-400 text-xs font-mono">
                                0 Delta (Unchanged)
                              </span>
                            )}
                          </div>
                        )}

                        {/* Action: Inspect Diff */}
                        <button
                          onClick={() => openDiff(scan.id, group.value)}
                          className="px-2.5 py-1 text-xs font-mono rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700/60 flex items-center gap-1.5 transition-colors"
                          title="Inspect diff against previous run"
                        >
                          <GitCompare className="w-3.5 h-3.5 text-cyan-400" />
                          Diff
                        </button>

                        {/* Action: View Scan details */}
                        <Link
                          href={`/scans/${scan.id}`}
                          className="p-1 rounded text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/60 transition-colors"
                          title="Open Scan Dashboard"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Interactive Diff Inspection Modal */}
      <DiffModal
        isOpen={!!inspectScanId}
        onClose={() => setInspectScanId(null)}
        scanId={inspectScanId}
        targetValue={inspectTargetValue}
      />
    </div>
  );
}
