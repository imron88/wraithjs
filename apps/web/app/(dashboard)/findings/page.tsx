import React from "react";
import { ShieldAlert } from "lucide-react";

export default function FindingsPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <ShieldAlert className="w-5 h-5 text-accent" />
          Findings & False-Positive Manager
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Review, triage, ignore, and restore discovered secret and attack-surface findings.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        False-Positive Manager and filterable findings table will be implemented in Phase 3.
      </div>
    </div>
  );
}
