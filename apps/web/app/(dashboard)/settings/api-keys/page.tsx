import React from "react";
import { KeyRound } from "lucide-react";

export default function ApiKeysPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <KeyRound className="w-5 h-5 text-accent" />
          Settings — API Keys
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Manage scoped REST API keys for CI/CD automation and the CLI wrapper.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        API Key generation (shown once, hashed at rest) and rate limiting will be implemented in Phase 10.
      </div>
    </div>
  );
}
