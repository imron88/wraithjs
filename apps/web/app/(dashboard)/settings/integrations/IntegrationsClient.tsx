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
  Globe,
  Trash2,
} from "lucide-react";

export default function IntegrationsClient() {
  // Slack state
  const [slackEnabled, setSlackEnabled] = useState(false);
  const [slackWebhookUrl, setSlackWebhookUrl] = useState("");
  const [slackChannel, setSlackChannel] = useState("#security-alerts");
  const [notifyOnNewFindingsOnly, setNotifyOnNewFindingsOnly] = useState(true);
  const [hasConfiguredSlackUrl, setHasConfiguredSlackUrl] = useState(false);

  // Shodan state (Phase 13)
  const [shodanEnabled, setShodanEnabled] = useState(false);
  const [shodanApiKey, setShodanApiKey] = useState("");
  const [hasConfiguredShodanKey, setHasConfiguredShodanKey] = useState(false);

  const [loading, setLoading] = useState(true);
  const [slackSaving, setSlackSaving] = useState(false);
  const [slackTesting, setSlackTesting] = useState(false);
  const [shodanSaving, setShodanSaving] = useState(false);
  const [shodanTesting, setShodanTesting] = useState(false);
  const [shodanClearing, setShodanClearing] = useState(false);

  const [slackStatusMessage, setSlackStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [shodanStatusMessage, setShodanStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      // Fetch Slack
      const [slackRes, shodanRes] = await Promise.all([
        fetch("/api/internal/settings/slack"),
        fetch("/api/internal/settings/shodan"),
      ]);

      if (slackRes.ok) {
        const slackJson = await slackRes.json();
        if (slackJson.success && slackJson.data) {
          setSlackEnabled(Boolean(slackJson.data.enabled));
          setSlackWebhookUrl(slackJson.data.webhookUrl || "");
          setHasConfiguredSlackUrl(Boolean(slackJson.data.hasConfiguredUrl));
          setSlackChannel(slackJson.data.channel || "#security-alerts");
          setNotifyOnNewFindingsOnly(slackJson.data.notifyOnNewFindingsOnly ?? true);
        }
      }

      if (shodanRes.ok) {
        const shodanJson = await shodanRes.json();
        if (shodanJson.success && shodanJson.data) {
          setShodanEnabled(Boolean(shodanJson.data.enabled));
          setShodanApiKey(shodanJson.data.apiKey || "");
          setHasConfiguredShodanKey(Boolean(shodanJson.data.hasConfiguredKey));
        }
      }
    } catch (err: any) {
      setSlackStatusMessage({
        type: "error",
        text: err?.message || "Failed to load integration settings",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSaveSlack = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSlackSaving(true);
      setSlackStatusMessage(null);
      const res = await fetch("/api/internal/settings/slack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: slackEnabled,
          webhookUrl: slackWebhookUrl,
          channel: slackChannel,
          notifyOnNewFindingsOnly,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save Slack settings");
      }

      setSlackStatusMessage({
        type: "success",
        text: "Slack integration settings saved successfully!",
      });
      if (json.data) {
        setSlackWebhookUrl(json.data.webhookUrl || "");
        setHasConfiguredSlackUrl(Boolean(json.data.hasConfiguredUrl));
      }
    } catch (err: any) {
      setSlackStatusMessage({
        type: "error",
        text: err?.message || "Error saving Slack configuration",
      });
    } finally {
      setSlackSaving(false);
    }
  };

  const handleTestSlackAlert = async () => {
    try {
      setSlackTesting(true);
      setSlackStatusMessage(null);
      const res = await fetch("/api/internal/settings/slack/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: slackWebhookUrl.includes("••••") ? undefined : slackWebhookUrl,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to deliver Slack test message");
      }

      setSlackStatusMessage({
        type: "success",
        text: "Test alert delivered to Slack channel successfully! Check your Slack workspace.",
      });
    } catch (err: any) {
      setSlackStatusMessage({
        type: "error",
        text: err?.message || "Failed to deliver test alert",
      });
    } finally {
      setSlackTesting(false);
    }
  };

  const handleSaveShodan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setShodanSaving(true);
      setShodanStatusMessage(null);
      const res = await fetch("/api/internal/settings/shodan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: shodanEnabled,
          apiKey: shodanApiKey,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save Shodan settings");
      }

      setShodanStatusMessage({
        type: "success",
        text: "Shodan integration settings saved securely (AES-256-GCM)!",
      });
      if (json.data) {
        setShodanApiKey(json.data.apiKey || "");
        setHasConfiguredShodanKey(Boolean(json.data.hasConfiguredKey));
      }
    } catch (err: any) {
      setShodanStatusMessage({
        type: "error",
        text: err?.message || "Error saving Shodan configuration",
      });
    } finally {
      setShodanSaving(false);
    }
  };

  const handleTestShodan = async () => {
    try {
      setShodanTesting(true);
      setShodanStatusMessage(null);
      const res = await fetch("/api/internal/settings/shodan/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: shodanApiKey.includes("••••") ? undefined : shodanApiKey,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to connect to Shodan API");
      }

      setShodanStatusMessage({
        type: "success",
        text: `Connected to Shodan API! Plan: ${json.plan || "Active"}${json.scanCredits !== undefined ? ` (${json.scanCredits} credits remaining)` : ""}`,
      });
    } catch (err: any) {
      setShodanStatusMessage({
        type: "error",
        text: err?.message || "Failed to connect to Shodan API",
      });
    } finally {
      setShodanTesting(false);
    }
  };

  const handleClearShodan = async () => {
    try {
      setShodanClearing(true);
      setShodanStatusMessage(null);
      const res = await fetch("/api/internal/settings/shodan", {
        method: "DELETE",
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to remove Shodan settings");
      }

      setShodanApiKey("");
      setShodanEnabled(false);
      setHasConfiguredShodanKey(false);
      setShodanStatusMessage({
        type: "success",
        text: "Shodan configuration cleared.",
      });
    } catch (err: any) {
      setShodanStatusMessage({
        type: "error",
        text: err?.message || "Error clearing Shodan settings",
      });
    } finally {
      setShodanClearing(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Header */}
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <Bell className="w-5 h-5 text-accent" />
          Settings — Integrations
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure third-party notification webhooks and optional intelligence providers.
        </p>
      </div>

      {/* Shodan Intelligence Card (Phase 13) */}
      <form
        onSubmit={handleSaveShodan}
        className="bg-surface rounded-lg border border-surface-border p-6 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between border-b border-surface-border pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded bg-cyan-950/60 text-cyan-400 border border-cyan-800/60">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100 font-mono flex items-center gap-2">
                Shodan Intelligence
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-900/40 text-cyan-300 border border-cyan-700/50">
                  Optional BYO Key (Rule #26)
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Enrich favicon hashes (<code className="text-slate-300 font-mono">http.favicon.hash:&lt;value&gt;</code>) with internet-wide exposure statistics.
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={shodanEnabled}
              onChange={(e) => setShodanEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-surface-elevated peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-500"></div>
          </label>
        </div>

        {shodanStatusMessage && (
          <div
            className={`p-3 rounded-md text-xs font-mono flex items-center gap-2 ${
              shodanStatusMessage.type === "success"
                ? "bg-emerald-950/50 text-emerald-300 border border-emerald-800"
                : "bg-rose-950/50 text-rose-300 border border-rose-800"
            }`}
          >
            {shodanStatusMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{shodanStatusMessage.text}</span>
          </div>
        )}

        <div className="space-y-4 pt-1">
          <div>
            <label className="block text-xs font-mono text-slate-300 mb-1">
              Shodan API Key
            </label>
            <input
              type="password"
              value={shodanApiKey}
              onChange={(e) => setShodanApiKey(e.target.value)}
              placeholder="Enter your Shodan API key..."
              className="w-full bg-surface-elevated border border-surface-border rounded px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <p className="text-[11px] text-slate-500 font-mono mt-1">
              Stored encrypted at rest with AES-256-GCM (Rule #8). Never logged or revealed in plaintext (Rule #7).
            </p>
          </div>

          <div className="p-3 bg-slate-900/60 rounded border border-surface-border text-[11px] font-mono text-slate-400 space-y-1">
            <p className="text-slate-300 font-semibold flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-cyan-400" />
              Hard Gate Rule #26: Offline-First Operation
            </p>
            <p>
              Favicon extraction, MurmurHash3 calculation, local fingerprint dictionary matching, intra-scan asset clustering, and ready-to-use Shodan dork strings function 100% offline without any API key.
            </p>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-surface-border">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTestShodan}
                disabled={shodanTesting || (!hasConfiguredShodanKey && !shodanApiKey)}
                className="px-3 py-1.5 text-xs font-mono rounded bg-surface-elevated text-slate-200 hover:text-slate-100 border border-surface-border hover:bg-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${shodanTesting ? "animate-spin" : ""}`} />
                {shodanTesting ? "Testing..." : "Test Connection"}
              </button>

              {hasConfiguredShodanKey && (
                <button
                  type="button"
                  onClick={handleClearShodan}
                  disabled={shodanClearing}
                  className="px-3 py-1.5 text-xs font-mono rounded bg-rose-950/40 text-rose-300 border border-rose-800/60 hover:bg-rose-900/40 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Key
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={shodanSaving}
              className="px-4 py-1.5 text-xs font-mono rounded bg-cyan-600 text-white font-semibold hover:bg-cyan-500 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {shodanSaving ? "Saving..." : "Save Shodan Settings"}
            </button>
          </div>
        </div>
      </form>

      {/* Slack Integration Card */}
      <form
        onSubmit={handleSaveSlack}
        className="bg-surface rounded-lg border border-surface-border p-6 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between border-b border-surface-border pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded bg-purple-950/60 text-purple-400 border border-purple-800/60">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100 font-mono">
                Slack Incoming Webhook
              </h2>
              <p className="text-xs text-slate-400">
                Deliver rich Block Kit finding alerts to a Slack channel when continuous monitoring detects new attack surface.
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={slackEnabled}
              onChange={(e) => setSlackEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-surface-elevated peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
          </label>
        </div>

        {slackStatusMessage && (
          <div
            className={`p-3 rounded-md text-xs font-mono flex items-center gap-2 ${
              slackStatusMessage.type === "success"
                ? "bg-emerald-950/50 text-emerald-300 border border-emerald-800"
                : "bg-rose-950/50 text-rose-300 border border-rose-800"
            }`}
          >
            {slackStatusMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{slackStatusMessage.text}</span>
          </div>
        )}

        <div className="space-y-4 pt-1">
          <div>
            <label className="block text-xs font-mono text-slate-300 mb-1">
              Webhook URL
            </label>
            <input
              type="text"
              value={slackWebhookUrl}
              onChange={(e) => setSlackWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX"
              className="w-full bg-surface-elevated border border-surface-border rounded px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-purple-500"
            />
            <p className="text-[11px] text-slate-500 font-mono mt-1">
              Create an Incoming Webhook in your Slack Workspace settings and paste the URL here. Encrypted at rest with AES-256-GCM.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1">
                Destination Channel (Reference)
              </label>
              <input
                type="text"
                value={slackChannel}
                onChange={(e) => setSlackChannel(e.target.value)}
                placeholder="#security-alerts"
                className="w-full bg-surface-elevated border border-surface-border rounded px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyOnNewFindingsOnly}
                  onChange={(e) => setNotifyOnNewFindingsOnly(e.target.checked)}
                  className="rounded bg-surface-elevated border-surface-border text-purple-600 focus:ring-0"
                />
                <span>Notify only when NEW findings are detected</span>
              </label>
            </div>
          </div>

          <div className="p-3 bg-slate-900/60 rounded border border-surface-border text-[11px] font-mono text-slate-400 space-y-1">
            <p className="text-slate-300 font-semibold flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-purple-400" />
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
              onClick={handleTestSlackAlert}
              disabled={slackTesting || (!hasConfiguredSlackUrl && !slackWebhookUrl)}
              className="px-3 py-1.5 text-xs font-mono rounded bg-surface-elevated text-slate-200 hover:text-slate-100 border border-surface-border hover:bg-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Send className={`w-3.5 h-3.5 ${slackTesting ? "animate-pulse" : ""}`} />
              {slackTesting ? "Sending Alert..." : "Send Test Alert"}
            </button>

            <button
              type="submit"
              disabled={slackSaving}
              className="px-4 py-1.5 text-xs font-mono rounded bg-purple-600 text-white font-semibold hover:bg-purple-500 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {slackSaving ? "Saving..." : "Save Slack Settings"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
