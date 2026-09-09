"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  Clock,
  Play,
  Pause,
  Plus,
  RefreshCw,
  Search,
  ExternalLink,
  Shield,
  Layers,
  ArrowUpRight,
  GitCompare,
  Trash2,
  X,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { DiffModal } from "@/components/history/DiffModal";

export interface MonitoredTargetItem {
  id: string;
  value: string;
  kind: string;
  ports?: string | null;
  ipv6Enabled: boolean;
  isMonitored: boolean;
  monitoringInterval: string;
  monitoringMode: string;
  nextRunAt?: string | null;
  lastScannedAt?: string | null;
  lastDiffNewCount: number;
  lastDiffResolvedCount: number;
  createdAt: string;
  updatedAt: string;
  latestScan?: {
    id: string;
    status: string;
    mode: string;
    findingsCount: number;
    wafFingerprint?: string | null;
    createdAt: string;
    startedAt?: string | null;
    finishedAt?: string | null;
  } | null;
  latestCompletedScan?: {
    id: string;
    status: string;
    mode: string;
    findingsCount: number;
    wafFingerprint?: string | null;
    createdAt: string;
    startedAt?: string | null;
    finishedAt?: string | null;
  } | null;
  activeScan?: {
    id: string;
    status: string;
    mode: string;
    findingsCount: number;
    createdAt: string;
  } | null;
  previousScan?: {
    id: string;
    status: string;
    findingsCount: number;
    finishedAt?: string | null;
  } | null;
}

interface MonitoringClientProps {
  initialTargets: MonitoredTargetItem[];
}

export function MonitoringClient({ initialTargets }: MonitoringClientProps) {
  const [targets, setTargets] = useState<MonitoredTargetItem[]>(initialTargets);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "deltas" | "clean" | "paused">("all");
  const [triggeringTargetId, setTriggeringTargetId] = useState<string | null>(null);
  const [togglingTargetId, setTogglingTargetId] = useState<string | null>(null);
  const [deletingTargetId, setDeletingTargetId] = useState<string | null>(null);

  // Diff Modal State
  const [diffScanId, setDiffScanId] = useState<string | null>(null);
  const [diffTargetValue, setDiffTargetValue] = useState<string>("");
  const [isDiffModalOpen, setIsDiffModalOpen] = useState(false);

  // Add Target Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [targetInput, setTargetInput] = useState("");
  const [intervalInput, setIntervalInput] = useState("24h");
  const [modeInput, setModeInput] = useState("domain");
  const [runBaseline, setRunBaseline] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Refresh data from server
  const refreshTargets = async () => {
    try {
      const res = await fetch("/api/internal/monitoring?all=true");
      if (res.ok) {
        const data = await res.json();
        setTargets(data.targets || []);
      }
    } catch (err) {
      console.error("Failed to refresh targets:", err);
    }
  };

  // Auto-poll targets if any scan is running or queued
  useEffect(() => {
    const hasActiveScan = targets.some(
      (t) => Boolean(t.activeScan) || t.latestScan?.status === "running" || t.latestScan?.status === "queued"
    );
    if (!hasActiveScan) return;

    const timer = setInterval(() => {
      refreshTargets();
    }, 4000);

    return () => clearInterval(timer);
  }, [targets]);

  // Trigger Immediate Scan ("Check Now")
  const handleTriggerScan = async (target: MonitoredTargetItem) => {
    try {
      setTriggeringTargetId(target.id);
      const res = await fetch(`/api/internal/monitoring/${target.id}/trigger`, {
        method: "POST",
      });
      if (res.ok) {
        await refreshTargets();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to trigger scan");
      }
    } catch (err) {
      console.error("Error triggering scan:", err);
    } finally {
      setTriggeringTargetId(null);
    }
  };

  // Toggle Pause/Resume
  const handleToggleMonitored = async (target: MonitoredTargetItem) => {
    try {
      setTogglingTargetId(target.id);
      const res = await fetch(`/api/internal/monitoring/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isMonitored: !target.isMonitored }),
      });
      if (res.ok) {
        await refreshTargets();
      }
    } catch (err) {
      console.error("Error toggling monitoring status:", err);
    } finally {
      setTogglingTargetId(null);
    }
  };

  // Untrack / Disable Monitoring
  const handleRemoveTarget = async (target: MonitoredTargetItem) => {
    if (!confirm(`Are you sure you want to stop monitoring ${target.value}?`)) return;
    try {
      setDeletingTargetId(target.id);
      const res = await fetch(`/api/internal/monitoring/${target.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setTargets((prev) => prev.filter((t) => t.id !== target.id));
      }
    } catch (err) {
      console.error("Error removing target:", err);
    } finally {
      setDeletingTargetId(null);
    }
  };

  // Add Monitored Target
  const handleAddTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetInput.trim()) return;

    setIsSubmitting(true);
    setAddError(null);

    try {
      const res = await fetch("/api/internal/monitoring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value: targetInput.trim(),
          interval: intervalInput,
          mode: modeInput,
          runBaseline,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to add target");
      }

      setTargetInput("");
      setIsAddModalOpen(false);
      await refreshTargets();
    } catch (err: any) {
      setAddError(err.message || "Failed to add monitored target");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Diff Modal
  const openDiff = (target: MonitoredTargetItem) => {
    const scanToDiff = target.latestCompletedScan || target.latestScan;
    if (scanToDiff) {
      setDiffScanId(scanToDiff.id);
      setDiffTargetValue(target.value);
      setIsDiffModalOpen(true);
    }
  };

  // Executive Metrics
  const activeMonitored = targets.filter((t) => t.isMonitored);
  const targetsWithDeltas = targets.filter((t) => t.isMonitored && t.lastDiffNewCount > 0);
  const cleanTargets = targets.filter((t) => t.isMonitored && t.lastDiffNewCount === 0 && t.lastScannedAt);
  const nextScheduled = activeMonitored
    .filter((t) => t.nextRunAt)
    .sort((a, b) => new Date(a.nextRunAt!).getTime() - new Date(b.nextRunAt!).getTime())[0];

  // Filtering
  const filteredTargets = targets.filter((t) => {
    const matchesSearch = t.value.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;

    if (statusFilter === "deltas") return t.isMonitored && t.lastDiffNewCount > 0;
    if (statusFilter === "clean") return t.isMonitored && t.lastDiffNewCount === 0 && t.lastScannedAt;
    if (statusFilter === "paused") return !t.isMonitored;
    return true;
  });

  const formatRelativeTime = (dateStr?: string | null) => {
    if (!dateStr) return "Never";
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.round(diffMs / (60 * 1000));
    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.round(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.round(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const formatCountdown = (dateStr?: string | null) => {
    if (!dateStr) return "Not scheduled";
    const target = new Date(dateStr);
    const now = new Date();
    const diffMs = target.getTime() - now.getTime();
    if (diffMs <= 0) return "Due now";
    const diffMins = Math.round(diffMs / (60 * 1000));
    if (diffMins < 60) return `in ${diffMins}m`;
    const diffHours = Math.round(diffMins / 60);
    if (diffHours < 24) return `in ${diffHours}h`;
    const diffDays = Math.round(diffHours / 24);
    return `in ${diffDays}d`;
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-5">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
            <Activity className="w-5 h-5 text-accent" />
            Attack Surface Monitoring
          </h1>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            Automated cron-style scheduled re-scans, regression diffing, and delta alerting.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={refreshTargets}
            className="px-3 py-2 rounded-lg bg-surface border border-surface-border text-xs font-mono text-slate-300 hover:text-slate-100 hover:border-slate-600 transition flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-accent text-slate-950 text-xs font-bold font-mono hover:bg-accent-hover transition flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Target
          </button>
        </div>
      </div>

      {/* Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
        <div className="p-4 rounded-lg bg-surface border border-surface-border space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Monitored Targets</span>
            <Activity className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100">{activeMonitored.length}</div>
          <div className="text-[11px] text-slate-500">Active surveillance targets</div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>New Findings (Deltas)</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-rose-400">
            {targetsWithDeltas.reduce((acc, t) => acc + t.lastDiffNewCount, 0)}
          </div>
          <div className="text-[11px] text-slate-500">Across {targetsWithDeltas.length} target(s)</div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Clean Targets</span>
            <CheckCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400">{cleanTargets.length}</div>
          <div className="text-[11px] text-slate-500">0 newly exposed secrets</div>
        </div>

        <div className="p-4 rounded-lg bg-surface border border-surface-border space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Next Automated Check</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-sm font-bold text-slate-200 truncate">
            {nextScheduled?.nextRunAt ? formatCountdown(nextScheduled.nextRunAt) : "None pending"}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {nextScheduled ? nextScheduled.value : "No active schedules"}
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 p-3 rounded-lg bg-surface border border-surface-border">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Filter targets by domain or IP..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded bg-surface-muted border border-surface-border text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-accent font-mono"
          />
        </div>

        <div className="flex items-center gap-1.5 w-full md:w-auto overflow-x-auto text-xs font-mono">
          <button
            onClick={() => setStatusFilter("all")}
            className={`px-3 py-1 rounded transition ${
              statusFilter === "all" ? "bg-accent text-slate-950 font-bold" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            All ({targets.length})
          </button>
          <button
            onClick={() => setStatusFilter("deltas")}
            className={`px-3 py-1 rounded transition ${
              statusFilter === "deltas" ? "bg-rose-500 text-slate-950 font-bold" : "text-rose-400 hover:text-rose-300"
            }`}
          >
            New Deltas ({targetsWithDeltas.length})
          </button>
          <button
            onClick={() => setStatusFilter("clean")}
            className={`px-3 py-1 rounded transition ${
              statusFilter === "clean" ? "bg-emerald-500 text-slate-950 font-bold" : "text-emerald-400 hover:text-emerald-300"
            }`}
          >
            Clean ({cleanTargets.length})
          </button>
          <button
            onClick={() => setStatusFilter("paused")}
            className={`px-3 py-1 rounded transition ${
              statusFilter === "paused" ? "bg-slate-700 text-slate-100 font-bold" : "text-slate-500 hover:text-slate-300"
            }`}
          >
            Paused ({targets.filter((t) => !t.isMonitored).length})
          </button>
        </div>
      </div>

      {/* Monitored Target Cards */}
      {filteredTargets.length === 0 ? (
        <div className="p-12 text-center rounded-lg bg-surface border border-surface-border space-y-3">
          <Activity className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="text-sm font-bold text-slate-300 font-mono">No Monitored Targets Found</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {searchQuery
              ? "No targets match your current search query."
              : "Register targets to continuously monitor client-side attack surface changes and surface new secrets."}
          </p>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-accent text-slate-950 text-xs font-bold font-mono hover:bg-accent-hover transition inline-flex items-center gap-1.5 mt-2"
          >
            <Plus className="w-4 h-4" /> Add First Target
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 font-mono">
          {filteredTargets.map((target) => {
            const hasDeltas = target.lastDiffNewCount > 0;
            const activeScan = target.activeScan || (target.latestScan?.status === "queued" || target.latestScan?.status === "running" ? target.latestScan : null);
            const isQueued = triggeringTargetId === target.id || Boolean(activeScan);

            return (
              <div
                key={target.id}
                className={`p-5 rounded-lg bg-surface border transition ${
                  hasDeltas ? "border-rose-500/50 bg-rose-950/10" : "border-surface-border hover:border-slate-700"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Target Info */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-cyan-400 hover:text-cyan-300 transition">
                        {target.value}
                      </span>
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-surface-muted border border-surface-border text-slate-400">
                        {target.kind}
                      </span>
                      <span
                        className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${
                          target.isMonitored
                            ? "border-cyan-500/30 text-cyan-400 bg-cyan-950/20"
                            : "border-slate-600 text-slate-500 bg-slate-800/30"
                        }`}
                      >
                        {target.isMonitored ? "Active" : "Paused"}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-950/30 border border-purple-800/40 text-purple-300">
                        {target.monitoringMode === "deep" ? "Deep Scan" : "Domain Scan"}
                      </span>
                      <span className="text-[10px] text-slate-400 bg-slate-800/40 px-2 py-0.5 rounded border border-surface-border">
                        Every {target.monitoringInterval}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                      <div>
                        <span className="text-slate-500">Last Scanned: </span>
                        <span>{formatRelativeTime(target.lastScannedAt)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Next Scheduled: </span>
                        <span className={target.isMonitored ? "text-amber-400 font-semibold" : "text-slate-600"}>
                          {target.isMonitored ? formatCountdown(target.nextRunAt) : "Paused"}
                        </span>
                      </div>
                      {(target.latestCompletedScan || target.latestScan) && (
                        <div>
                          <span className="text-slate-500">Total Findings: </span>
                          <span className="text-slate-200">{(target.latestCompletedScan || target.latestScan)!.findingsCount}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Middle: Delta Status */}
                  <div className="flex items-center gap-2">
                    {hasDeltas ? (
                      <div className="px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-400 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 animate-pulse text-rose-400" />
                        <div>
                          <div className="text-xs font-bold">+{target.lastDiffNewCount} New Finding(s)</div>
                          <div className="text-[10px] text-rose-300/80">Surface change detected</div>
                        </div>
                        {(target.latestCompletedScan || target.latestScan) && (
                          <button
                            onClick={() => openDiff(target)}
                            className="ml-2 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-[11px] font-bold transition flex items-center gap-1 text-rose-300 hover:text-rose-100"
                            title="Inspect regression diff"
                          >
                            <GitCompare className="w-3 h-3" /> Diff
                          </button>
                        )}
                      </div>
                    ) : target.lastScannedAt ? (
                      <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center gap-2">
                        <CheckCircle className="w-4 h-4" />
                        <div>
                          <div className="text-xs font-bold">Clean Target</div>
                          <div className="text-[10px] text-emerald-400/80">0 newly exposed secrets</div>
                        </div>
                      </div>
                    ) : (
                      <div className="px-3 py-1.5 rounded-lg bg-slate-800/40 border border-surface-border text-slate-500 text-xs">
                        Awaiting initial scan
                      </div>
                    )}
                  </div>

                  {/* Right: Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {activeScan && (
                      <Link
                        href={`/scans/${activeScan.id}`}
                        className="px-2.5 py-1.5 rounded bg-cyan-950/50 border border-cyan-500/40 text-cyan-400 hover:bg-cyan-900/50 hover:text-cyan-200 text-xs font-bold transition flex items-center gap-1.5"
                        title="View live scan running in background"
                      >
                        <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                        <span className="capitalize">{activeScan.status} (Live)</span>
                      </Link>
                    )}

                    <button
                      onClick={() => handleTriggerScan(target)}
                      disabled={isQueued}
                      className="px-3 py-1.5 rounded bg-accent/10 border border-accent/30 text-accent text-xs font-bold hover:bg-accent/20 transition disabled:opacity-60 flex items-center gap-1.5"
                      title={activeScan ? `Scan is currently ${activeScan.status}` : "Run manual check now"}
                    >
                      {triggeringTargetId === target.id ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Triggering...</span>
                        </>
                      ) : activeScan?.status === "running" ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                          <span>Scanning...</span>
                        </>
                      ) : activeScan?.status === "queued" ? (
                        <>
                          <Clock className="w-3 h-3 text-amber-400" />
                          <span>Queued...</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" />
                          <span>Check Now</span>
                        </>
                      )}
                    </button>

                    {(target.latestCompletedScan || target.latestScan) && (
                      <Link
                        href={`/scans/${(target.latestCompletedScan || target.latestScan)!.id}`}
                        className="px-2.5 py-1.5 rounded bg-surface border border-surface-border text-xs text-slate-300 hover:text-slate-100 hover:border-slate-600 transition flex items-center gap-1"
                        title="View latest scan"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}

                    <button
                      onClick={() => handleToggleMonitored(target)}
                      disabled={togglingTargetId === target.id}
                      className="p-1.5 rounded bg-surface border border-surface-border text-slate-400 hover:text-slate-200 transition"
                      title={target.isMonitored ? "Pause automated monitoring" : "Resume automated monitoring"}
                    >
                      {target.isMonitored ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
                    </button>

                    <button
                      onClick={() => handleRemoveTarget(target)}
                      disabled={deletingTargetId === target.id}
                      className="p-1.5 rounded bg-surface border border-surface-border text-slate-500 hover:text-rose-400 hover:border-rose-900 transition"
                      title="Untrack target"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Target Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-surface border border-surface-border rounded-xl max-w-lg w-full p-6 space-y-5 font-mono">
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent" />
                Add Monitored Target
              </h2>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-200 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {addError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{addError}</span>
              </div>
            )}

            <form onSubmit={handleAddTarget} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold block">Target Domain or URL</label>
                <input
                  type="text"
                  placeholder="e.g. app.target.com, 192.168.1.50:8080"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className="w-full p-2.5 rounded bg-surface-muted border border-surface-border text-slate-200 placeholder-slate-500 focus:outline-none focus:border-accent"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold block">Monitoring Interval</label>
                  <select
                    value={intervalInput}
                    onChange={(e) => setIntervalInput(e.target.value)}
                    className="w-full p-2.5 rounded bg-surface-muted border border-surface-border text-slate-200 focus:outline-none focus:border-accent"
                  >
                    <option value="1h">Every 1 Hour</option>
                    <option value="6h">Every 6 Hours</option>
                    <option value="12h">Every 12 Hours</option>
                    <option value="24h">Every 24 Hours (Daily)</option>
                    <option value="7d">Every 7 Days (Weekly)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold block">Scan Mode</label>
                  <select
                    value={modeInput}
                    onChange={(e) => setModeInput(e.target.value)}
                    className="w-full p-2.5 rounded bg-surface-muted border border-surface-border text-slate-200 focus:outline-none focus:border-accent"
                  >
                    <option value="domain">Domain Recon</option>
                    <option value="deep">Deep Dynamic Crawl</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="runBaseline"
                  checked={runBaseline}
                  onChange={(e) => setRunBaseline(e.target.checked)}
                  className="rounded border-surface-border text-accent focus:ring-accent"
                />
                <label htmlFor="runBaseline" className="text-slate-300 cursor-pointer">
                  Run immediate baseline scan upon saving
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded bg-surface border border-surface-border text-slate-400 hover:text-slate-200 text-xs font-mono transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !targetInput.trim()}
                  className="px-4 py-2 rounded bg-accent text-slate-950 font-bold text-xs font-mono hover:bg-accent-hover transition disabled:opacity-50"
                >
                  {isSubmitting ? "Adding Target..." : "Save Target"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Regression Diff Modal */}
      <DiffModal
        isOpen={isDiffModalOpen}
        onClose={() => setIsDiffModalOpen(false)}
        scanId={diffScanId}
        targetValue={diffTargetValue}
      />
    </div>
  );
}
