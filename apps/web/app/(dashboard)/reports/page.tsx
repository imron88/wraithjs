import React from "react";
import { FileText } from "lucide-react";

export default function ReportsPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <FileText className="w-5 h-5 text-accent" />
          Security Reports & PDF Exports
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Generate, download, and manage professional PDF audit reports per scan.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        PDF security report generation via Playwright will be implemented in Phase 7.
      </div>
    </div>
  );
}
