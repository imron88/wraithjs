import React from "react";
import { Activity } from "lucide-react";

export default function MonitoringPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <Activity className="w-5 h-5 text-accent" />
          Attack Surface Monitoring
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Scheduled rescans and continuous delta detection for saved assets.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        Continuous scheduled monitoring and diff surfacing will be implemented in Phase 8.
      </div>
    </div>
  );
}
