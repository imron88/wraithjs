import React from "react";
import { MessageSquare } from "lucide-react";

export default function IntegrationsPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <MessageSquare className="w-5 h-5 text-accent" />
          Settings — Integrations (Slack Alerts)
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure Slack Incoming Webhook alerts for new attack-surface findings.
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        Slack incoming webhook integration and test alert dispatcher will be implemented in Phase 11.
      </div>
    </div>
  );
}
