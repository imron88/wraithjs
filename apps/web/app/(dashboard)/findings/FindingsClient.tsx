"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Search,
  Filter,
  Eye,
  RotateCcw,
  CheckCircle2,
  AlertOctagon,
  FileCode,
  Globe,
  ExternalLink,
  Bot,
} from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RedactedValue } from "@/components/ui/RedactedValue";
import { IgnoreModal } from "@/components/findings/IgnoreModal";
import { FindingDetailModal, FindingDetailData } from "@/components/findings/FindingDetailModal";

interface FindingCounts {
  total: number;
  active: number;
  ignored: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

interface FindingsClientProps {
  initialFindings: FindingDetailData[];
  initialCounts: FindingCounts;
}

export function FindingsClient({
  initialFindings,
  initialCounts,
}: FindingsClientProps) {
  const [findings, setFindings] = useState<FindingDetailData[]>(initialFindings);
  const [counts, setCounts] = useState<FindingCounts>(initialCounts);

  // Filters
  const [statusTab, setStatusTab] = useState<"active" | "ignored" | "all">("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  // Modals state
  const [detailFinding, setDetailFinding] = useState<FindingDetailData | null>(null);
  const [ignoreTargetFinding, setIgnoreTargetFinding] = useState<FindingDetailData | null>(null);

  // Derive unique categories for the dropdown
  const categories = useMemo(() => {
    const set = new Set<string>();
    findings.forEach((f) => {
      if (f.category) set.add(f.category);
    });
    return Array.from(set).sort();
  }, [findings]);

  // Filter findings in memory for ultra-fast responsive UI
  const filteredFindings = useMemo(() => {
    return findings.filter((f) => {
      // Status filter
      if (statusTab === "active" && f.status !== "active") return false;
      if (statusTab === "ignored" && f.status !== "ignored") return false;

      // Severity filter
      if (selectedSeverity !== "all" && f.severity.toLowerCase() !== selectedSeverity.toLowerCase()) {
        return false;
      }

      // Category filter
      if (selectedCategory !== "all" && f.category !== selectedCategory) {
        return false;
      }

      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesCategory = f.category?.toLowerCase().includes(query);
        const matchesRedacted = f.redactedValue?.toLowerCase().includes(query);
        const matchesLocation = f.fileLine?.toLowerCase().includes(query);
        const matchesTarget = f.scan?.target?.value?.toLowerCase().includes(query);
        if (!matchesCategory && !matchesRedacted && !matchesLocation && !matchesTarget) {
          return false;
        }
      }

      return true;
    });
  }, [findings, statusTab, selectedSeverity, selectedCategory, searchQuery]);

  // Reveal secret action (calls POST /api/internal/findings/[id]/reveal)
  const handleRevealRequest = async (findingId: string): Promise<string> => {
    const res = await fetch(`/api/internal/findings/${findingId}/reveal`, {
      method: "POST",
    });
    if (!res.ok) {
      throw new Error("Failed to reveal secret value");
    }
    const data = await res.json();
    return data.revealed;
  };

  // Ignore finding action
  const handleIgnoreConfirm = async (findingId: string, reason: string) => {
    const res = await fetch(`/api/internal/findings/${findingId}/ignore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });

    if (!res.ok) {
      throw new Error("Failed to ignore finding");
    }

    const data = await res.json();
    setFindings((prev) =>
      prev.map((f) =>
        f.id === findingId
          ? {
              ...f,
              status: "ignored",
              ignoreReason: data.finding.ignoreReason,
              ignoredAt: data.finding.ignoredAt,
            }
          : f
      )
    );

    setCounts((prev) => ({
      ...prev,
      active: Math.max(0, prev.active - 1),
      ignored: prev.ignored + 1,
    }));
  };

  // Restore finding action
  const handleRestore = async (findingId: string) => {
    const res = await fetch(`/api/internal/findings/${findingId}/restore`, {
      method: "POST",
    });

    if (!res.ok) {
      throw new Error("Failed to restore finding");
    }

    setFindings((prev) =>
      prev.map((f) =>
        f.id === findingId
          ? {
              ...f,
              status: "active",
              ignoreReason: null,
              ignoredAt: null,
            }
          : f
      )
    );

    setCounts((prev) => ({
      ...prev,
      active: prev.active + 1,
      ignored: Math.max(0, prev.ignored - 1),
    }));

    if (detailFinding && detailFinding.id === findingId) {
      setDetailFinding((prev) =>
        prev
          ? {
              ...prev,
              status: "active",
              ignoreReason: null,
              ignoredAt: null,
            }
          : null
      );
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-5">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
            <ShieldAlert className="w-5 h-5 text-accent" />
            Findings & False-Positive Manager
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Review, triage, ignore, and restore discovered secrets and exposed client-side assets.
          </p>
        </div>

        <Link
          href="/scans/new"
          className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-mono font-bold text-xs transition-colors shadow-lg shadow-cyan-950/40 w-fit"
        >
          Launch New Scan
        </Link>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">Total Discovered</span>
            <ShieldAlert className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {counts.total}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            All detected findings across all scans
          </p>
        </div>

        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">Active (Actionable)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400">
            {counts.active}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Included in PDF reports & webhook alerts
          </p>
        </div>

        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">Ignored / False Positives</span>
            <ShieldX className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-400">
            {counts.ignored}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Excluded from reports but retained in audit
          </p>
        </div>

        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">High / Critical Risk</span>
            <AlertOctagon className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-red-400">
            {counts.critical + counts.high}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Requiring immediate key rotation
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-xl bg-surface border border-surface-border space-y-3">
        {/* Status Tabs */}
        <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#090d16] border border-slate-850">
            <button
              onClick={() => setStatusTab("active")}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-colors ${
                statusTab === "active"
                  ? "bg-slate-800 text-cyan-400 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Active Findings ({counts.active})
            </button>
            <button
              onClick={() => setStatusTab("ignored")}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-colors ${
                statusTab === "ignored"
                  ? "bg-slate-800 text-amber-400 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Ignored / False Positives ({counts.ignored})
            </button>
            <button
              onClick={() => setStatusTab("all")}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-colors ${
                statusTab === "all"
                  ? "bg-slate-800 text-slate-200 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              All Records ({counts.total})
            </button>
          </div>

          <div className="text-xs font-mono text-slate-400">
            Showing <strong className="text-slate-200">{filteredFindings.length}</strong> findings
          </div>
        </div>

        {/* Search & Dropdown Filters */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search category, location, secret, or target..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#0a0d14] border border-slate-800 text-slate-200 font-mono text-xs focus:outline-none focus:border-cyan-500 placeholder:text-slate-600"
            />
          </div>

          {/* Severity Filter */}
          <div>
            <select
              value={selectedSeverity}
              onChange={(e) => setSelectedSeverity(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-[#0a0d14] border border-slate-800 text-slate-200 font-mono text-xs focus:outline-none focus:border-cyan-500"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="info">Info</option>
            </select>
          </div>

          {/* Category Filter */}
          <div>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-[#0a0d14] border border-slate-800 text-slate-200 font-mono text-xs focus:outline-none focus:border-cyan-500"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Findings Table */}
      <div className="rounded-xl border border-surface-border bg-surface overflow-hidden">
        {filteredFindings.length === 0 ? (
          <div className="p-12 text-center text-xs font-mono text-slate-500 space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-600 mx-auto" />
            <p>No findings matching the selected filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-[#0a0d14] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Severity</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Evidence / Secret</th>
                  <th className="py-3 px-4 font-semibold">Target & Location</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850">
                {filteredFindings.map((finding) => (
                  <tr
                    key={finding.id}
                    className="hover:bg-slate-900/40 transition-colors"
                  >
                    {/* Severity */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SeverityBadge severity={finding.severity} />
                    </td>

                    {/* Category */}
                    <td className="py-3 px-4 text-slate-200 whitespace-nowrap font-medium">
                      <div className="flex items-center gap-1.5">
                        <span>{finding.category}</span>
                        {finding.aiImpact && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-mono bg-cyan-950/50 text-cyan-400 border border-cyan-500/30">
                            <Bot className="w-2.5 h-2.5" />
                            AI
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Secret with Reveal Action */}
                    <td className="py-3 px-4 max-w-xs truncate">
                      <RedactedValue
                        redacted={finding.redactedValue}
                        onRevealRequest={() => handleRevealRequest(finding.id)}
                      />
                    </td>

                    {/* Target & Location */}
                    <td className="py-3 px-4 text-slate-300 max-w-xs truncate">
                      <div className="flex items-center gap-1 text-[11px] text-slate-400">
                        <Globe className="w-3 h-3 text-cyan-400 shrink-0" />
                        <span className="truncate">
                          {finding.scan?.target?.value || "Target"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-slate-500 truncate mt-0.5">
                        <FileCode className="w-3 h-3 text-purple-400 shrink-0" />
                        <span className="truncate">{finding.fileLine || "—"}</span>
                      </div>
                    </td>

                    {/* Status Pill */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      {finding.status === "active" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-950/60 text-emerald-400 border border-emerald-800/60">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
                          Active
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-amber-950/60 text-amber-400 border border-amber-800/60">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
                            Ignored
                          </span>
                          {finding.ignoreReason && (
                            <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                              {finding.ignoreReason}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Actions Column */}
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        onClick={() => setDetailFinding(finding)}
                        title="View details & context snippet"
                        className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      {finding.status === "active" ? (
                        <button
                          onClick={() => setIgnoreTargetFinding(finding)}
                          title="Mark as false positive / ignore"
                          className="px-2 py-1 rounded bg-amber-950/40 hover:bg-amber-900/60 border border-amber-800/60 text-amber-300 font-mono text-[11px] transition-colors"
                        >
                          Ignore
                        </button>
                      ) : (
                        <button
                          onClick={() => handleRestore(finding.id)}
                          title="Restore finding to active status"
                          className="px-2 py-1 rounded bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/60 text-emerald-300 font-mono text-[11px] transition-colors"
                        >
                          Restore
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      <IgnoreModal
        findingId={ignoreTargetFinding?.id || ""}
        findingCategory={ignoreTargetFinding?.category || ""}
        redactedValue={ignoreTargetFinding?.redactedValue || ""}
        isOpen={Boolean(ignoreTargetFinding)}
        onClose={() => setIgnoreTargetFinding(null)}
        onConfirm={handleIgnoreConfirm}
      />

      <FindingDetailModal
        finding={detailFinding}
        isOpen={Boolean(detailFinding)}
        onClose={() => setDetailFinding(null)}
        onIgnoreClick={(f) => {
          setDetailFinding(null);
          setIgnoreTargetFinding(f);
        }}
        onRestoreClick={handleRestore}
        onRevealRequest={handleRevealRequest}
      />
    </div>
  );
}
