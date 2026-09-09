"use client";

import React, { useState } from "react";
import {
  FileCode,
  Globe,
  X,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Check,
  Copy,
} from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RedactedValue } from "@/components/ui/RedactedValue";
import { Bot, Sparkles, AlertCircle, Loader2 } from "lucide-react";

export interface FindingDetailData {
  id: string;
  category: string;
  severity: string;
  confidence: string;
  redactedValue: string;
  fileLine?: string | null;
  rawSnippet?: string | null;
  status: string;
  ignoreReason?: string | null;
  ignoredAt?: string | Date | null;
  aiImpact?: string | null;
  aiExploitation?: string | null;
  aiRemediation?: string | null;
  aiRank?: number | null;
  createdAt: string | Date;
  scan?: {
    id: string;
    target?: {
      value: string;
    };
  };
}

interface FindingDetailModalProps {
  finding: FindingDetailData | null;
  isOpen: boolean;
  onClose: () => void;
  onIgnoreClick: (finding: FindingDetailData) => void;
  onRestoreClick: (findingId: string) => Promise<void>;
  onRevealRequest: (findingId: string) => Promise<string>;
}

export function FindingDetailModal({
  finding,
  isOpen,
  onClose,
  onIgnoreClick,
  onRestoreClick,
  onRevealRequest,
}: FindingDetailModalProps) {
  const [restoring, setRestoring] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedDork, setCopiedDork] = useState(false);
  const [analyzingAI, setAnalyzingAI] = useState(false);
  const [aiData, setAiData] = useState<{
    impact?: string | null;
    exploitation?: string | null;
    remediation?: string | null;
    rank?: number | null;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  let clusterMeta: {
    hash?: number;
    dork?: string;
    hosts?: string[];
    matchedSoftware?: string | null;
    shodanTotal?: number | null;
  } | null = null;

  if (finding?.category === "AssetCluster" && finding.rawSnippet) {
    try {
      clusterMeta = JSON.parse(finding.rawSnippet);
    } catch {}
  }

  // Sync AI state whenever finding changes
  React.useEffect(() => {
    if (finding) {
      setAiData({
        impact: finding.aiImpact,
        exploitation: finding.aiExploitation,
        remediation: finding.aiRemediation,
        rank: finding.aiRank,
      });
      setAiError(null);
    }
  }, [finding]);

  if (!isOpen || !finding) return null;

  const handleTriggerAI = async () => {
    setAnalyzingAI(true);
    setAiError(null);
    try {
      const res = await fetch(`/api/internal/ai/analyze-finding/${finding.id}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "AI analysis failed");
      }
      setAiData({
        impact: data.finding.aiImpact,
        exploitation: data.finding.aiExploitation,
        remediation: data.finding.aiRemediation,
        rank: finding.aiRank,
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setAiError(errMsg);
    } finally {
      setAnalyzingAI(false);
    }
  };

  if (!isOpen || !finding) return null;

  const handleRestore = async () => {
    setRestoring(true);
    try {
      await onRestoreClick(finding.id);
    } finally {
      setRestoring(false);
    }
  };

  const handleCopySnippet = () => {
    if (finding.rawSnippet) {
      navigator.clipboard.writeText(finding.rawSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="w-full max-w-2xl rounded-xl bg-[#090d16] border border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#0d121f]">
          <div className="flex items-center gap-3">
            <SeverityBadge severity={finding.severity} />
            <h3 className="font-mono text-sm font-bold text-slate-100">
              {finding.category}
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-850 text-slate-400 border border-slate-750">
              Confidence: {finding.confidence}
            </span>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Metadata Grid */}
          <div className="grid grid-cols-2 gap-3 text-xs font-mono">
            <div className="p-3 rounded-lg bg-[#0a0d14] border border-slate-850 space-y-1">
              <span className="text-slate-500 text-[11px] block flex items-center gap-1">
                <Globe className="w-3 h-3 text-cyan-400" /> Target
              </span>
              <span className="text-slate-200 font-semibold truncate block">
                {finding.scan?.target?.value || "Target"}
              </span>
            </div>

            <div className="p-3 rounded-lg bg-[#0a0d14] border border-slate-850 space-y-1">
              <span className="text-slate-500 text-[11px] block flex items-center gap-1">
                <FileCode className="w-3 h-3 text-purple-400" /> Location
              </span>
              <span className="text-slate-200 truncate block">
                {finding.fileLine || "Unknown"}
              </span>
            </div>
          </div>

          {/* Secret Evidence with Click-to-Reveal */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 font-mono block">
              Secret Evidence (Redacted by Default — Click Eye to Unmask):
            </label>
            <div className="p-3 rounded-lg bg-[#0a0d14] border border-slate-850 flex items-center justify-between">
              <RedactedValue
                redacted={finding.redactedValue}
                onRevealRequest={() => onRevealRequest(finding.id)}
              />
              <span className="text-[11px] text-slate-500 font-mono">
                Hard Gate Rule #4 Protected
              </span>
            </div>
          </div>

          {/* Favicon Asset Cluster Card (Phase 13) */}
          {clusterMeta && (
            <div className="p-4 rounded-lg bg-[#0a0d14] border border-cyan-800/50 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-cyan-400 font-semibold flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  Favicon Intelligence & Shodan Dork
                </span>
                {clusterMeta.matchedSoftware && (
                  <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-700/60 text-[10px]">
                    {clusterMeta.matchedSoftware}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-slate-400 block">Shodan Query Dork:</span>
                <div className="flex items-center justify-between p-2 rounded bg-black border border-slate-800">
                  <code className="text-cyan-300 text-xs">{clusterMeta.dork}</code>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(clusterMeta?.dork || "");
                      setCopiedDork(true);
                      setTimeout(() => setCopiedDork(false), 2000);
                    }}
                    className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700"
                  >
                    {copiedDork ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Dork</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {clusterMeta.hosts && clusterMeta.hosts.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Clustered Infrastructure Hosts:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {clusterMeta.hosts.map((h: string) => (
                      <span key={h} className="px-2 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-800 text-[11px]">
                        {h}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {typeof clusterMeta.shodanTotal === "number" && (
                <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-800 flex items-center justify-between">
                  <span>Internet-wide exposures indexed by Shodan:</span>
                  <span className="text-cyan-400 font-semibold">{clusterMeta.shodanTotal} host(s)</span>
                </div>
              )}
            </div>
          )}

          {/* Code Snippet Context */}
          {finding.rawSnippet && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 font-mono block">
                  Context Snippet:
                </label>
                <button
                  onClick={handleCopySnippet}
                  className="text-[11px] font-mono text-slate-400 hover:text-slate-200 flex items-center gap-1"
                >
                  {copiedSnippet ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-slate-400" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <div className="p-3 rounded-lg bg-black border border-slate-800 overflow-x-auto">
                <pre className="font-mono text-xs text-cyan-300 whitespace-pre-wrap leading-relaxed">
                  {finding.rawSnippet}
                </pre>
              </div>
            </div>
          )}

          {/* AI Security Intelligence Section */}
          <div className="space-y-2 pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-bold text-slate-200 font-mono">
                  AI Security Intelligence
                </span>
                {aiData?.rank && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 border border-purple-500/30">
                    Rank #{aiData.rank} Priority
                  </span>
                )}
              </div>

              {!aiData?.impact && (
                <button
                  type="button"
                  onClick={handleTriggerAI}
                  disabled={analyzingAI}
                  className="px-2.5 py-1 rounded bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 text-cyan-300 font-mono text-[11px] transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {analyzingAI ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 text-cyan-400" />
                      <span>Analyze with AI</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {aiError && (
              <div className="p-2.5 rounded bg-rose-950/20 border border-rose-500/30 text-rose-300 font-mono text-[11px] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{aiError}</span>
              </div>
            )}

            {aiData?.impact ? (
              <div className="p-3.5 rounded-lg bg-[#080c14] border border-cyan-950/50 space-y-3 font-mono text-xs">
                <div>
                  <span className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider block mb-1">
                    1. Potential Impact
                  </span>
                  <p className="text-slate-300 leading-relaxed text-xs">
                    {aiData.impact}
                  </p>
                </div>

                {aiData.exploitation && (
                  <div className="pt-2 border-t border-slate-850">
                    <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block mb-1">
                      2. Plausible Exploitation Path
                    </span>
                    <p className="text-slate-300 leading-relaxed text-xs">
                      {aiData.exploitation}
                    </p>
                  </div>
                )}

                {aiData.remediation && (
                  <div className="pt-2 border-t border-slate-850">
                    <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block mb-1">
                      3. Step-by-Step Remediation
                    </span>
                    <p className="text-slate-300 leading-relaxed text-xs whitespace-pre-wrap">
                      {aiData.remediation}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              !analyzingAI && (
                <div className="p-3 rounded-lg bg-[#080c14] border border-slate-850 text-slate-500 font-mono text-[11px] flex items-center justify-between">
                  <span>No AI analysis recorded for this finding yet.</span>
                  <span className="text-[10px] text-slate-600">On-demand & Additive</span>
                </div>
              )
            )}
          </div>

          {/* Ignored State Banner if applicable */}
          {finding.status === "ignored" && (
            <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-800/50 text-xs font-mono text-amber-300 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                <span>Marked as False Positive / Ignored</span>
              </div>
              {finding.ignoreReason && (
                <div className="text-slate-300 text-[11px]">
                  Reason: <span className="text-amber-200">{finding.ignoreReason}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-[#0d121f]">
          <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Detected {new Date(finding.createdAt).toLocaleString()}
          </span>

          <div className="flex items-center gap-2">
            {finding.status === "active" ? (
              <button
                onClick={() => {
                  onClose();
                  onIgnoreClick(finding);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-950/40 hover:bg-amber-900/60 border border-amber-800/60 text-amber-300 font-mono text-xs transition-colors"
              >
                Ignore Finding
              </button>
            ) : (
              <button
                onClick={handleRestore}
                disabled={restoring}
                className="px-3 py-1.5 rounded-lg bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/60 text-emerald-300 font-mono text-xs transition-colors disabled:opacity-50"
              >
                {restoring ? "Restoring..." : "Restore to Active"}
              </button>
            )}

            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-850 text-slate-300 font-mono text-xs transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
