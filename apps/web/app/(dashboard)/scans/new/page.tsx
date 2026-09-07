import React from "react";
import { PlusCircle } from "lucide-react";

export default function NewScanPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <PlusCircle className="w-5 h-5 text-accent" />
          New Scan — Smart Target Selection
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure recon and crawl settings for authorized target assets. (Full form coming in Phase 2)
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        New Scan Form & Real-time Progress Pipeline will be completed in Phase 2.
      </div>
    </div>
  );
}
