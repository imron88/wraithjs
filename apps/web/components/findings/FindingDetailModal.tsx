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
