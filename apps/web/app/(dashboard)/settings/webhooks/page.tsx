import React from "react";
import { Webhook } from "lucide-react";

export default function WebhooksPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <Webhook className="w-5 h-5 text-accent" />
          Settings — Scan Webhooks
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure HMAC-signed event callbacks for scan completion and failure.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        Webhook subscriptions with HMAC-SHA256 signing and retry logging will be implemented in Phase 11.
      </div>
    </div>
  );
}
