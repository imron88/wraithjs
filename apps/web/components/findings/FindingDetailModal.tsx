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
  Database,
  Layers,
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
  metadata?: string | null;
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
  onIgnoreClick?: (finding: FindingDetailData) => void;
  onRestoreClick?: (findingId: string) => Promise<void>;
  onRevealRequest?: (findingId: string) => Promise<string>;
}

export function FindingDetailModal({
  finding,
  isOpen,
  onClose,
  onRevealRequest,
  onIgnoreClick,
  onRestoreClick,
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

  let takeoverMeta: any = null;
  if (finding?.category === "SubdomainTakeover" && finding?.rawSnippet) {
    try {
      takeoverMeta = JSON.parse(finding.rawSnippet);
    } catch {}
  }

  let axfrMeta: any = null;
  if (finding?.category === "DnsMisconfiguration" && finding?.rawSnippet) {
    try {
      axfrMeta = JSON.parse(finding.rawSnippet);
    } catch {}
  }

  let bucketMeta: any = null;
  if (finding?.category === "cloud-storage-exposure" && finding?.rawSnippet) {
    try {
      bucketMeta = JSON.parse(finding.rawSnippet);
    } catch {}
  }

  let exposureMeta: any = null;
  if (finding?.category === "exposure-misconfiguration") {
    const raw = finding.metadata || finding.rawSnippet;
    if (raw) {
      try {
        exposureMeta = JSON.parse(raw);
      } catch {}
    }
  }

  let appMapMeta: any = null;
  if (finding?.category === "application-map") {
    const raw = finding.metadata || finding.rawSnippet;
    if (raw) {
      try {
        appMapMeta = JSON.parse(raw);
      } catch {}
    }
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
    if (!onRestoreClick) return;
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
                onRevealRequest={
                  onRevealRequest
                    ? () => onRevealRequest(finding.id)
                    : undefined
                }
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

          {/* Subdomain Takeover Risk Card (Phase 14) */}
          {takeoverMeta && (
            <div className="p-4 rounded-lg bg-red-950/20 border border-red-800/60 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-red-400 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-red-400" />
                  Dangling CNAME Takeover Detected (Critical)
                </span>
                <span className="px-2 py-0.5 rounded bg-red-950 text-red-300 border border-red-700/60 text-[10px]">
                  {takeoverMeta.service}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-red-900/40">
                  <span className="text-slate-400 text-[11px]">Subdomain:</span>
                  <code className="text-red-300 text-xs">{takeoverMeta.subdomain}</code>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-red-900/40">
                  <span className="text-slate-400 text-[11px]">Dangling CNAME Target:</span>
                  <code className="text-amber-300 text-xs">{takeoverMeta.cname}</code>
                </div>
                {takeoverMeta.matchedSignature && (
                  <div className="p-2 rounded bg-black/60 border border-red-900/40 space-y-1">
                    <span className="text-slate-400 text-[11px] block">Matched Unclaimed Resource Signature:</span>
                    <code className="text-red-200 text-[11px] block font-semibold">{takeoverMeta.matchedSignature}</code>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-red-300/80">
                Rule #24 Enforced: WraithJS performs detection only and never registers or claims unclaimed cloud resources.
              </p>
            </div>
          )}

          {/* AXFR Zone Transfer Misconfiguration Card (Phase 14) */}
          {axfrMeta && (
            <div className="p-4 rounded-lg bg-amber-950/20 border border-amber-800/60 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-amber-400 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  DNS AXFR Zone Transfer Allowed (High)
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700/60 text-[10px]">
                  RFC 1035 / 5936
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-amber-900/40">
                  <span className="text-slate-400 text-[11px]">Authoritative Nameserver:</span>
                  <code className="text-amber-300 text-xs">{axfrMeta.nameserver}:{axfrMeta.port}</code>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-amber-900/40">
                  <span className="text-slate-400 text-[11px]">Zone Domain:</span>
                  <code className="text-slate-200 text-xs">{axfrMeta.domain}</code>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-amber-900/40">
                  <span className="text-slate-400 text-[11px]">Records Disclosed:</span>
                  <span className="text-amber-400 font-semibold">{axfrMeta.recordCount} resource record(s)</span>
                </div>
              </div>

              <p className="text-[11px] text-amber-300/80">
                Rule #25 Enforced: Zone transfer checked via standard passive query on TCP port 53.
              </p>
            </div>
          )}

          {/* Cloud Storage Exposure Card (Phase 15) */}
          {bucketMeta && (
            <div className="p-4 rounded-lg bg-red-950/20 border border-red-800/60 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-red-400 font-semibold flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-red-400" />
                  Public Cloud Storage Bucket Exposure (High)
                </span>
                <span className="px-2 py-0.5 rounded bg-red-950 text-red-300 border border-red-700/60 text-[10px] uppercase">
                  {bucketMeta.provider}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-red-900/40">
                  <span className="text-slate-400 text-[11px]">Bucket Name:</span>
                  <code className="text-amber-300 text-xs font-semibold">{bucketMeta.bucketName}</code>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-red-900/40">
                  <span className="text-slate-400 text-[11px]">Endpoint URL:</span>
                  <code className="text-slate-200 text-xs break-all">{bucketMeta.url}</code>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-red-900/40">
                  <span className="text-slate-400 text-[11px]">Public Object Listing:</span>
                  <span className="text-red-400 font-semibold">Enabled (Unauthenticated XML Listing)</span>
                </div>
                {bucketMeta.sampleObjects && bucketMeta.sampleObjects.length > 0 && (
                  <div className="p-2 rounded bg-black/60 border border-red-900/40 space-y-1">
                    <span className="text-slate-400 text-[11px] block">Discovered Sample Objects:</span>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {bucketMeta.sampleObjects.map((obj: string) => (
                        <span key={obj} className="px-2 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-800 text-[11px]">
                          {obj}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-red-300/80">
                Rule #23 Enforced: Strictly read-only GET/HEAD queries. Zero mutation requests and zero bulk downloads.
              </p>
            </div>
          )}

          {/* Exposure Misconfiguration Card (Phase 16) */}
          {exposureMeta && (
            <div className="p-4 rounded-lg bg-amber-950/20 border border-amber-800/60 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-amber-400 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  {exposureMeta.templateName || "Exposed Misconfiguration"}
                </span>
                {exposureMeta.techStack && (
                  <span className="px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-700/60 text-[10px]">
                    Runs: {exposureMeta.techStack}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-amber-900/40">
                  <span className="text-slate-400 text-[11px]">Exposed Path:</span>
                  <code className="text-amber-300 text-xs font-semibold">{exposureMeta.path}</code>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-amber-900/40">
                  <span className="text-slate-400 text-[11px]">Endpoint URL:</span>
                  <code className="text-slate-200 text-xs break-all">{exposureMeta.url}</code>
                </div>
                {exposureMeta.statusCode && (
                  <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-amber-900/40">
                    <span className="text-slate-400 text-[11px]">HTTP Status:</span>
                    <span className="text-emerald-400 font-semibold">{exposureMeta.statusCode} OK</span>
                  </div>
                )}
              </div>

              {exposureMeta.description && (
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {exposureMeta.description}
                </p>
              )}

              <p className="text-[11px] text-amber-300/80">
                Rule #21 Enforced: Scoped to known misconfigurations & sensitive exposures only. Zero exploit payloads.
              </p>
            </div>
          )}

          {/* Application Surface Map Card (Phase 17) */}
          {appMapMeta && (
            <div className="p-4 rounded-lg bg-indigo-950/20 border border-indigo-800/60 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-indigo-400 font-semibold flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-400" />
                  Authenticated Surface Map Entry
                </span>
                <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-700/60 text-[10px] uppercase">
                  Area: {appMapMeta.area || "general"}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between p-2 rounded bg-black/60 border border-indigo-900/40">
                  <span className="text-slate-400 text-[11px]">Route / Method:</span>
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-900/60 text-indigo-300 font-bold text-[10px]">
                      {appMapMeta.method || "GET"}
                    </span>
                    <code className="text-amber-300 text-xs font-semibold">{appMapMeta.path}</code>
                  </div>
                </div>

                {appMapMeta.roleStatus && Object.keys(appMapMeta.roleStatus).length > 0 && (
                  <div className="p-2 rounded bg-black/60 border border-indigo-900/40 space-y-1.5">
                    <span className="text-slate-400 text-[11px] block">Role Reachability Matrix:</span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {Object.entries(appMapMeta.roleStatus).map(([role, status]) => (
                        <div
                          key={role}
                          className="flex items-center justify-between px-2 py-1 rounded bg-slate-900/80 border border-slate-800 text-[11px]"
                        >
                          <span className="text-slate-300 capitalize">{role}</span>
                          <span
                            className={`font-semibold ${
                              status === 200 || status === 201
                                ? "text-emerald-400"
                                : status === 401 || status === 403
                                ? "text-amber-400"
                                : "text-slate-400"
                            }`}
                          >
                            HTTP {String(status)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {appMapMeta.shapeDiff?.detected && (
                  <div className="p-2 rounded bg-amber-950/30 border border-amber-800/40 text-[11px] text-amber-300 flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Response schema difference detected across authenticated role tiers.</span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-indigo-300/80">
                Rule #22 Enforced: Surface mapping strictly catalogs authorized endpoints & state matrix without vulnerability exploitation.
              </p>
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
            {finding.status === "active" && onIgnoreClick ? (
              <button
                onClick={() => {
                  onClose();
                  onIgnoreClick(finding);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-950/40 hover:bg-amber-900/60 border border-amber-800/60 text-amber-300 font-mono text-xs transition-colors"
              >
                Ignore Finding
              </button>
            ) : finding.status !== "active" && onRestoreClick ? (
              <button
                onClick={handleRestore}
                disabled={restoring}
                className="px-3 py-1.5 rounded-lg bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/60 text-emerald-300 font-mono text-xs transition-colors disabled:opacity-50"
              >
                {restoring ? "Restoring..." : "Restore to Active"}
              </button>
            ) : null}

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
