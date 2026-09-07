"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  MessageSquare,
  Send,
  Save,
  Check,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Shield,
  Bell,
} from "lucide-react";

export default function IntegrationsClient() {
  const [enabled, setEnabled] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [channel, setChannel] = useState("#security-alerts");
  const [notifyOnNewFindingsOnly, setNotifyOnNewFindingsOnly] = useState(true);
  const [hasConfiguredUrl, setHasConfiguredUrl] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchSlackSettings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/internal/settings/slack");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.success && json.data) {
        setEnabled(Boolean(json.data.enabled));
        setWebhookUrl(json.data.webhookUrl || "");
        setHasConfiguredUrl(Boolean(json.data.hasConfiguredUrl));
        setChannel(json.data.channel || "#security-alerts");
        setNotifyOnNewFindingsOnly(json.data.notifyOnNewFindingsOnly ?? true);
      }
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text: err?.message || "Failed to load Slack settings",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSlackSettings();
  }, [fetchSlackSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setStatusMessage(null);
      const res = await fetch("/api/internal/settings/slack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          webhookUrl,
          channel,
          notifyOnNewFindingsOnly,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save settings");
      }

      setStatusMessage({
        type: "success",
        text: "Slack integration settings saved successfully!",
      });
      if (json.data) {
        setWebhookUrl(json.data.webhookUrl || "");
        setHasConfiguredUrl(Boolean(json.data.hasConfiguredUrl));
      }
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text: err?.message || "Error saving configuration",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestAlert = async () => {
    try {
      setTesting(true);
      setStatusMessage(null);
      const res = await fetch("/api/internal/settings/slack/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: webhookUrl.includes("••••") ? undefined : webhookUrl,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to deliver Slack test message");
      }

      setStatusMessage({
        type: "success",
        text: "Test alert delivered to Slack channel successfully! Check your Slack workspace.",
      });
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text: err?.message || "Failed to deliver test alert",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <MessageSquare className="w-5 h-5 text-accent" />
          Settings — Integrations (Slack Alerts)
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure real-time Slack notifications for new attack-surface findings detected during continuous monitoring scans.
        </p>
      </div>

      {statusMessage && (
        <div
          className={`p-3 rounded-md text-xs font-mono flex items-center gap-2 ${
            statusMessage.type === "success"
              ? "bg-emerald-950/40 border border-emerald-800/60 text-emerald-200"
              : "bg-rose-950/40 border border-rose-800/60 text-rose-200"
          }`}
        >
          {statusMessage.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Slack Card */}
        <div className="bg-surface border border-surface-border rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-surface-border pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-surface-elevated border border-surface-border flex items-center justify-center text-accent">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-100 font-mono flex items-center gap-2">
                  Slack Incoming Webhook
                  {hasConfiguredUrl && enabled ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/50 text-emerald-400 border border-emerald-800/60 font-mono">
                      Active
                    </span>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 font-mono">
                      Not Configured
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-400">
                  Sends structured Block Kit messages with finding severity badges and masked secret previews.
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-surface-elevated peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-300 after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent peer-checked:after:bg-slate-900 peer-checked:after:border-slate-900"></div>
            </label>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1">
                Webhook URL
              </label>
              <input
                type="text"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX"
                className="w-full bg-surface-elevated border border-surface-border rounded px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-accent"
              />
              <p className="text-[11px] text-slate-500 font-mono mt-1">
                Create an Incoming Webhook in your Slack Workspace settings and paste the URL here. Webhook URLs are encrypted at rest with AES-256-GCM.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  Destination Channel (Reference)
                </label>
                <input
                  type="text"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  placeholder="#security-alerts"
                  className="w-full bg-surface-elevated border border-surface-border rounded px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-accent"
                />
              </div>

              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnNewFindingsOnly}
                    onChange={(e) => setNotifyOnNewFindingsOnly(e.target.checked)}
                    className="rounded bg-surface-elevated border-surface-border text-accent focus:ring-0"
                  />
                  <span>Notify only when NEW findings are detected</span>
                </label>
              </div>
            </div>
          </div>

          <div className="p-3 bg-slate-900/60 rounded border border-surface-border text-[11px] font-mono text-slate-400 space-y-1">
            <p className="text-slate-300 font-semibold flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-accent" />
              Hard Gate Rule #4 Redaction Protection
            </p>
            <p>
              Slack notification alerts automatically redact secret values (e.g. <code className="text-slate-200">AKIA****************1234</code>).
              Unmasked secrets are never transmitted across chat channels.
            </p>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-surface-border">
            <button
              type="button"
              onClick={handleTestAlert}
              disabled={testing || (!hasConfiguredUrl && !webhookUrl)}
              className="px-3 py-1.5 text-xs font-mono rounded bg-surface-elevated text-slate-200 hover:text-slate-100 border border-surface-border hover:bg-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Send className={`w-3.5 h-3.5 ${testing ? "animate-pulse" : ""}`} />
              {testing ? "Sending Alert..." : "Send Test Alert"}
            </button>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-xs font-mono rounded bg-accent text-slate-900 font-semibold hover:bg-accent/90 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
