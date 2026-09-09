"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  GitCompare,
  PlusCircle,
  CheckCircle2,
  MinusCircle,
  FileCode,
  Globe,
  Loader2,
  Calendar,
  Layers,
} from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RedactedValue } from "@/components/ui/RedactedValue";

interface DiffFinding {
  id?: string;
  category: string;
  severity: string;
  confidence?: string | null;
  location?: string | null;
  fileLine?: string | null;
  redactedValue: string;
  rawSnippet?: string | null;
  status?: string;
  createdAt?: string | Date;
  assetUrl?: string | null;
}

interface DiffResponse {
  currentScan: {
    id: string;
    target: { id: string; value: string; kind: string };
    mode: string;
    status: string;
    createdAt: string;
    finishedAt?: string | null;
    findingsCount: number;
  };
  previousScan: {
    id: string;
    mode: string;
    status: string;
    createdAt: string;
    finishedAt?: string | null;
    findingsCount: number;
  } | null;
  isBaseline: boolean;
  delta: {
    newCount: number;
    resolvedCount: number;
    unchangedCount: number;
    totalCurrent: number;
    totalPrevious: number;
  };
  newFindings: DiffFinding[];
  resolvedFindings: DiffFinding[];
  unchangedFindings: DiffFinding[];
}

interface DiffModalProps {
  isOpen: boolean;
  onClose: () => void;
  scanId: string | null;
  targetValue?: string;
}

export function DiffModal({ isOpen, onClose, scanId, targetValue }: DiffModalProps) {
  const [activeTab, setActiveTab] = useState<"new" | "resolved" | "unchanged">("new");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [diffData, setDiffData] = useState<DiffResponse | null>(null);

  useEffect(() => {
    if (!isOpen || !scanId) {
      setDiffData(null);
      return;
    }

    let isMounted = true;
    async function fetchDiff() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/internal/scans/${scanId}/diff`);
        if (!res.ok) {
          throw new Error(`Failed to load diff: HTTP ${res.status}`);
        }
        const data: DiffResponse = await res.json();
        if (isMounted) {
          setDiffData(data);
          // Default to 'new' if there are new findings, else 'resolved' or 'unchanged'
          if (data.delta.newCount > 0) {
            setActiveTab("new");
          } else if (data.delta.resolvedCount > 0) {
            setActiveTab("resolved");
          } else {
            setActiveTab("unchanged");
          }
        }
      } catch (err: unknown) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Error fetching scan diff");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    fetchDiff();

    return () => {
      isMounted = false;
    };
  }, [isOpen, scanId]);

  if (!isOpen) return null;

  const handleReveal = async (findingId: string): Promise<string> => {
    const res = await fetch(`/api/internal/findings/${findingId}/reveal`, {
      method: "POST",
    });
    if (!res.ok) {
      throw new Error(`Reveal failed: HTTP ${res.status}`);
    }
    const data = await res.json();
    return data.secret;
  };

  const getActiveList = (): DiffFinding[] => {
    if (!diffData) return [];
    if (activeTab === "new") return diffData.newFindings;
    if (activeTab === "resolved") return diffData.resolvedFindings;
    return diffData.unchangedFindings;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-4xl bg-neutral-950 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800/80 bg-neutral-900/50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyan-950/40 border border-cyan-800/50 text-cyan-400">
              <GitCompare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-neutral-100 flex items-center gap-2">
                Scan Regression & Diff Inspection
                {diffData?.isBaseline && (
                  <span className="text-xs px-2 py-0.5 rounded bg-blue-950/50 text-blue-400 border border-blue-800/40 font-mono">
                    Baseline Scan
                  </span>
                )}
              </h2>
              <p className="text-xs text-neutral-400 flex items-center gap-2 mt-0.5 font-mono">
                <Globe className="w-3.5 h-3.5 text-neutral-500" />
                {targetValue || diffData?.currentScan.target.value || "Target Scan"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center gap-3 text-neutral-400">
            <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
            <p className="text-sm font-mono">Calculating regression diff across consecutive runs...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-rose-400 font-mono text-sm">
            {error}
          </div>
        ) : diffData ? (
          <div className="flex-1 overflow-y-auto flex flex-col min-h-0">
            {diffData.currentScan.status !== "completed" && (
              <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/30 text-amber-300 text-xs flex items-center gap-2 font-mono">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400 flex-shrink-0" />
                <span>
                  Notice: This scan is currently <strong>{diffData.currentScan.status}</strong>. Findings and regression delta reflect discoveries so far and will finalize upon completion.
                </span>
              </div>
            )}
            {/* Comparison Overview Bar */}
            <div className="grid grid-cols-2 gap-4 p-5 bg-neutral-900/30 border-b border-neutral-800/60 text-xs">
              <div className="p-3 rounded-lg bg-neutral-900/60 border border-neutral-800 flex flex-col gap-1.5">
                <span className="text-neutral-400 font-medium uppercase tracking-wider text-[10px]">
                  Current Scan Run
                </span>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-neutral-200 font-semibold truncate max-w-[200px]">
                    {diffData.currentScan.id}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 font-mono text-[11px]">
                    {diffData.currentScan.findingsCount} findings
                  </span>
                </div>
                <span className="text-neutral-500 font-mono text-[11px] flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {new Date(diffData.currentScan.createdAt).toLocaleString()}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-neutral-900/60 border border-neutral-800 flex flex-col gap-1.5">
                <span className="text-neutral-400 font-medium uppercase tracking-wider text-[10px]">
                  {diffData.previousScan ? "Preceding Baseline" : "Previous Run"}
                </span>
                {diffData.previousScan ? (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-neutral-200 font-semibold truncate max-w-[200px]">
                        {diffData.previousScan.id}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 font-mono text-[11px]">
                        {diffData.previousScan.findingsCount} findings
                      </span>
                    </div>
                    <span className="text-neutral-500 font-mono text-[11px] flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(diffData.previousScan.createdAt).toLocaleString()}
                    </span>
                  </>
                ) : (
                  <div className="text-neutral-500 italic py-1">
                    No earlier completed scan found. This run represents the initial baseline.
                  </div>
                )}
              </div>
            </div>

            {/* Diff Delta Tabs */}
            <div className="flex border-b border-neutral-800/80 px-6 pt-3 bg-neutral-950 gap-2">
              <button
                onClick={() => setActiveTab("new")}
                className={`pb-3 px-3 text-xs font-medium font-mono border-b-2 flex items-center gap-2 transition-all ${
                  activeTab === "new"
                    ? "border-rose-500 text-rose-400"
                    : "border-transparent text-neutral-400 hover:text-neutral-200"
                }`}
              >
                <PlusCircle className="w-3.5 h-3.5" />
                New Findings ({diffData.delta.newCount})
              </button>

              <button
                onClick={() => setActiveTab("resolved")}
                className={`pb-3 px-3 text-xs font-medium font-mono border-b-2 flex items-center gap-2 transition-all ${
                  activeTab === "resolved"
                    ? "border-emerald-500 text-emerald-400"
                    : "border-transparent text-neutral-400 hover:text-neutral-200"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Resolved / Removed ({diffData.delta.resolvedCount})
              </button>

              <button
                onClick={() => setActiveTab("unchanged")}
                className={`pb-3 px-3 text-xs font-medium font-mono border-b-2 flex items-center gap-2 transition-all ${
                  activeTab === "unchanged"
                    ? "border-neutral-400 text-neutral-200"
                    : "border-transparent text-neutral-400 hover:text-neutral-200"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Unchanged ({diffData.delta.unchangedCount})
              </button>
            </div>

            {/* Findings List for Active Tab */}
            <div className="p-6 space-y-3 flex-1 overflow-y-auto">
              {getActiveList().length === 0 ? (
                <div className="py-12 text-center text-neutral-500 font-mono text-xs flex flex-col items-center justify-center gap-2">
                  <div className="w-10 h-10 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-400">
                    <MinusCircle className="w-5 h-5" />
                  </div>
                  {activeTab === "new" && "Zero new findings detected compared to previous run."}
                  {activeTab === "resolved" && "Zero findings were resolved in this scan run."}
                  {activeTab === "unchanged" && "No persistent unchanged findings."}
                </div>
              ) : (
                getActiveList().map((finding, idx) => (
                  <div
                    key={finding.id || idx}
                    className={`p-4 rounded-lg border transition-all ${
                      activeTab === "new"
                        ? "bg-rose-950/10 border-rose-900/40 hover:border-rose-700/60"
                        : activeTab === "resolved"
                        ? "bg-emerald-950/10 border-emerald-900/40 hover:border-emerald-700/60"
                        : "bg-neutral-900/40 border-neutral-800/80 hover:border-neutral-700/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={finding.severity} />
                        <span className="text-xs font-semibold text-neutral-200">
                          {finding.category}
                        </span>
                        {finding.confidence && (
                          <span className="text-[10px] text-neutral-500 font-mono">
                            [{finding.confidence} confidence]
                          </span>
                        )}
                      </div>
                      {finding.fileLine && (
                        <div className="flex items-center gap-1.5 text-xs text-neutral-400 font-mono bg-neutral-900/80 px-2 py-0.5 rounded border border-neutral-800">
                          <FileCode className="w-3 h-3 text-cyan-400" />
                          <span>{finding.fileLine}</span>
                        </div>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-4">
                      <div className="flex-1 max-w-xl">
                        <RedactedValue
                          redacted={finding.redactedValue}
                          onRevealRequest={finding.id ? () => handleReveal(finding.id!) : undefined}
                          className="text-xs"
                        />
                      </div>
                      {activeTab === "new" && (
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-rose-950/60 text-rose-400 border border-rose-800/40">
                          + Newly Discovered
                        </span>
                      )}
                      {activeTab === "resolved" && (
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
                          - Resolved
                        </span>
                      )}
                    </div>

                    {finding.rawSnippet && (
                      <div className="mt-2.5 p-2 bg-neutral-950 rounded border border-neutral-900 font-mono text-[11px] text-neutral-400 overflow-x-auto">
                        <code>{finding.rawSnippet}</code>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-neutral-800/80 bg-neutral-900/40 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors font-mono"
          >
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
}
