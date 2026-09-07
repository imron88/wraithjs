import React from "react";
import { History } from "lucide-react";

export default function HistoryPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <History className="w-5 h-5 text-accent" />
          Scan History Center
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Historical scan records and timeline diffs per target.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        Per-target scan timeline and delta diffs will be implemented in Phase 4.
      </div>
    </div>
  );
}
