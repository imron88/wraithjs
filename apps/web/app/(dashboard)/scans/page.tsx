import React from "react";
import { Radio } from "lucide-react";

export default function ScansPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <Radio className="w-5 h-5 text-accent" />
          Active Scans
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Currently running and queued scan operations.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        Active scan monitor will be linked to the live SSE stream in Phase 2.
      </div>
    </div>
  );
}
