"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Webhook as WebhookIcon,
  Plus,
  Copy,
  Check,
  Trash2,
  AlertTriangle,
  X,
  Shield,
  Clock,
  Activity,
  Send,
  FileText,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Zap,
} from "lucide-react";

interface WebhookItem {
  id: string;
  name: string;
  url: string;
  events: string;
  isActive: boolean;
  lastDeliveryStatus: string | null;
  lastDeliveredAt: string | null;
  createdAt: string;
  deliveryCount?: number;
}

interface DeliveryLogItem {
  id: string;
  event: string;
  statusCode: number | null;
  durationMs: number | null;
  success: boolean;
  attempts: number;
  error: string | null;
  createdAt: string;
}

export default function WebhooksClient() {
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [subCompleted, setSubCompleted] = useState(true);
  const [subFailed, setSubFailed] = useState(true);
  const [creating, setCreating] = useState(false);

  // Secret Modal (Rule #7)
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Deliveries Modal
  const [selectedWebhook, setSelectedWebhook] = useState<WebhookItem | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryLogItem[]>([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);

  // Action status
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; success: boolean; message: string } | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const fetchWebhooks = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/internal/webhooks");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.success) {
        setWebhooks(data.data || []);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load webhooks");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWebhooks();
  }, [fetchWebhooks]);

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    const eventsList = [];
    if (subCompleted) eventsList.push("scan.completed");
    if (subFailed) eventsList.push("scan.failed");

    try {
      setCreating(true);
      setError(null);
      const res = await fetch("/api/internal/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "Webhook Subscription",
          url: url.trim(),
          events: eventsList.join(",") || "scan.completed,scan.failed",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create webhook");
      }

      setShowCreateModal(false);
      setName("");
      setUrl("");
      // Rule #7: Display secret once
      setRevealedSecret(data.secret);
      await fetchWebhooks();
    } catch (err: any) {
      setError(err?.message || "Failed to create webhook");
    } finally {
      setCreating(false);
    }
  };

  const handleTestWebhook = async (wh: WebhookItem) => {
    try {
      setTestingId(wh.id);
      setTestResult(null);
      const res = await fetch(`/api/internal/webhooks/${wh.id}/test`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success) {
        setTestResult({
          id: wh.id,
          success: true,
          message: data.message || "Test ping succeeded (HTTP 200)",
        });
      } else {
        setTestResult({
          id: wh.id,
          success: false,
          message: data.error || "Test ping failed",
        });
      }
      await fetchWebhooks();
    } catch (err: any) {
      setTestResult({
        id: wh.id,
        success: false,
        message: err.message || "Network error",
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleActive = async (wh: WebhookItem) => {
    try {
      const res = await fetch(`/api/internal/webhooks/${wh.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !wh.isActive }),
      });
      if (res.ok) {
        await fetchWebhooks();
      }
    } catch (err) {
      console.error("Failed to toggle webhook active state:", err);
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    try {
      const res = await fetch(`/api/internal/webhooks/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeleteConfirmId(null);
        await fetchWebhooks();
      }
    } catch (err) {
      console.error("Failed to delete webhook:", err);
    }
  };

  const handleViewDeliveries = async (wh: WebhookItem) => {
    setSelectedWebhook(wh);
    setLoadingDeliveries(true);
    try {
      const res = await fetch(`/api/internal/webhooks/${wh.id}/deliveries`);
      const data = await res.json();
      if (data.success) {
        setDeliveries(data.data.deliveries || []);
      }
    } catch (err) {
      console.error("Failed to fetch deliveries:", err);
    } finally {
      setLoadingDeliveries(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const totalActive = webhooks.filter((w) => w.isActive).length;
  const totalDeliveries = webhooks.reduce((acc, w) => acc + (w.deliveryCount || 0), 0);
  const successfulWebhooks = webhooks.filter((w) => w.lastDeliveryStatus === "success").length;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
            <WebhookIcon className="w-5 h-5 text-accent" />
            Settings — Scan Webhooks
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Configure HMAC-SHA256 signed event callbacks for automated scan completion and failure triggers.
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-2 px-3 py-1.5 bg-accent hover:bg-accent/90 text-slate-900 font-medium text-xs rounded-md shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Webhook
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-950/40 border border-red-800/60 rounded-md text-red-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-surface rounded-lg border border-surface-border flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">Total Subscriptions</p>
            <p className="text-2xl font-bold text-slate-100 mt-1 font-mono">{webhooks.length}</p>
          </div>
          <div className="p-2.5 bg-surface-elevated rounded-lg border border-surface-border text-slate-400">
            <WebhookIcon className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-surface rounded-lg border border-surface-border flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">Active Webhooks</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1 font-mono">{totalActive}</p>
          </div>
          <div className="p-2.5 bg-surface-elevated rounded-lg border border-surface-border text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-surface rounded-lg border border-surface-border flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">Total Deliveries</p>
            <p className="text-2xl font-bold text-sky-400 mt-1 font-mono">{totalDeliveries}</p>
          </div>
          <div className="p-2.5 bg-surface-elevated rounded-lg border border-surface-border text-sky-400">
            <Activity className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-surface rounded-lg border border-surface-border flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">Healthy Endpoints</p>
            <p className="text-2xl font-bold text-slate-100 mt-1 font-mono">
              {webhooks.length > 0 ? `${successfulWebhooks}/${webhooks.length}` : "—"}
            </p>
          </div>
          <div className="p-2.5 bg-surface-elevated rounded-lg border border-surface-border text-accent">
            <Shield className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Webhook Table */}
      <div className="bg-surface rounded-lg border border-surface-border overflow-hidden">
        <div className="p-4 border-b border-surface-border flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200 font-mono flex items-center gap-2">
            <Zap className="w-4 h-4 text-accent" />
            Configured Endpoints
          </h2>
          <button
            onClick={fetchWebhooks}
            className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1 font-mono transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {loading && webhooks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 font-mono flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            Loading webhooks...
          </div>
        ) : webhooks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No webhook endpoints registered yet. Click &quot;Add Webhook&quot; to subscribe to scan events.
          </div>
        ) : (
          <div className="divide-y divide-surface-border">
            {webhooks.map((wh) => (
              <div key={wh.id} className="p-4 hover:bg-surface-elevated/40 transition-colors">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-100 text-sm font-mono">{wh.name}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-mono border uppercase tracking-wider ${
                          wh.isActive
                            ? "bg-emerald-950/40 text-emerald-400 border-emerald-800/60"
                            : "bg-slate-800/60 text-slate-400 border-slate-700"
                        }`}
                      >
                        {wh.isActive ? "Active" : "Paused"}
                      </span>

                      {wh.lastDeliveryStatus === "success" && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-sky-950/40 text-sky-400 border border-sky-800/60 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Last Delivery: 200 OK
                        </span>
                      )}
                      {wh.lastDeliveryStatus === "failed" && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-rose-950/40 text-rose-400 border border-rose-800/60 flex items-center gap-1">
                          <XCircle className="w-3 h-3" />
                          Delivery Failed
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono text-slate-400 truncate">
                      <span className="text-slate-200 truncate">{wh.url}</span>
                    </div>

                    <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400 pt-1 flex-wrap">
                      <span>
                        Events:{" "}
                        <span className="text-slate-300">
                          {wh.events.split(",").join(", ")}
                        </span>
                      </span>
                      <span>•</span>
                      <span>
                        Created: {new Date(wh.createdAt).toLocaleDateString()}
                      </span>
                      {wh.lastDeliveredAt && (
                        <>
                          <span>•</span>
                          <span>
                            Last Delivered: {new Date(wh.lastDeliveredAt).toLocaleTimeString()}
                          </span>
                        </>
                      )}
                    </div>

                    {testResult && testResult.id === wh.id && (
                      <div
                        className={`mt-2 p-2 rounded text-xs font-mono flex items-center gap-2 ${
                          testResult.success
                            ? "bg-emerald-950/40 text-emerald-300 border border-emerald-800/60"
                            : "bg-rose-950/40 text-rose-300 border border-rose-800/60"
                        }`}
                      >
                        {testResult.success ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                        ) : (
                          <XCircle className="w-4 h-4 shrink-0 text-rose-400" />
                        )}
                        <span>{testResult.message}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleTestWebhook(wh)}
                      disabled={testingId === wh.id}
                      className="px-2.5 py-1 text-xs font-mono rounded bg-surface-elevated hover:bg-slate-700 text-slate-300 hover:text-slate-100 border border-surface-border flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      title="Send test ping event"
                    >
                      <Send className={`w-3.5 h-3.5 ${testingId === wh.id ? "animate-pulse" : ""}`} />
                      {testingId === wh.id ? "Testing..." : "Test"}
                    </button>

                    <button
                      onClick={() => handleViewDeliveries(wh)}
                      className="px-2.5 py-1 text-xs font-mono rounded bg-surface-elevated hover:bg-slate-700 text-slate-300 hover:text-slate-100 border border-surface-border flex items-center gap-1.5 transition-colors"
                      title="View delivery logs"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-400" />
                      Logs
                    </button>

                    <button
                      onClick={() => handleToggleActive(wh)}
                      className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                        wh.isActive
                          ? "bg-amber-950/30 text-amber-300 border-amber-800/50 hover:bg-amber-900/40"
                          : "bg-emerald-950/30 text-emerald-300 border-emerald-800/50 hover:bg-emerald-900/40"
                      }`}
                    >
                      {wh.isActive ? "Pause" : "Enable"}
                    </button>

                    {deleteConfirmId === wh.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleDeleteWebhook(wh.id)}
                          className="px-2 py-1 text-[11px] font-mono rounded bg-rose-900/80 hover:bg-rose-800 text-rose-100 transition-colors"
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(null)}
                          className="px-2 py-1 text-[11px] font-mono rounded bg-surface-elevated hover:bg-slate-700 text-slate-400 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setDeleteConfirmId(wh.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 rounded border border-transparent hover:border-rose-900/50 transition-colors"
                        title="Delete Webhook"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* CREATE WEBHOOK MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface border border-surface-border rounded-lg max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <h3 className="text-base font-bold text-slate-100 font-mono flex items-center gap-2">
                <Plus className="w-4 h-4 text-accent" />
                Add Webhook Subscription
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWebhook} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  Webhook Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. SIEM Ingestion Endpoint"
                  className="w-full bg-surface-elevated border border-surface-border rounded px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  Payload URL <span className="text-accent">*</span>
                </label>
                <input
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://api.yourdomain.com/wraithjs-receiver"
                  className="w-full bg-surface-elevated border border-surface-border rounded px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-300 mb-2">
                  Subscribed Events
                </label>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={subCompleted}
                      onChange={(e) => setSubCompleted(e.target.checked)}
                      className="rounded bg-surface-elevated border-surface-border text-accent focus:ring-0"
                    />
                    <span>scan.completed — Triggered when a scan finishes successfully</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={subFailed}
                      onChange={(e) => setSubFailed(e.target.checked)}
                      className="rounded bg-surface-elevated border-surface-border text-accent focus:ring-0"
                    />
                    <span>scan.failed — Triggered when a scan fails fatally</span>
                  </label>
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-surface-border text-[11px] font-mono text-slate-400 space-y-1">
                <p className="text-slate-300 font-semibold flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-accent" />
                  HMAC-SHA256 Payload Signature
                </p>
                <p>
                  Every delivery includes an <code className="text-slate-200">X-WraithJS-Signature</code> header.
                  The signing secret will be displayed once upon creation.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3 py-1.5 text-xs font-mono rounded bg-surface-elevated text-slate-300 hover:text-slate-100 border border-surface-border"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !url.trim()}
                  className="px-4 py-1.5 text-xs font-mono rounded bg-accent text-slate-900 font-semibold hover:bg-accent/90 disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Generate & Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ONE-TIME SECRET MODAL (Rule #7) */}
      {revealedSecret && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-surface border-2 border-accent/50 rounded-lg max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-accent">
              <Shield className="w-6 h-6" />
              <h3 className="text-base font-bold font-mono text-slate-100">
                Webhook Signing Secret Created (Rule #7)
              </h3>
            </div>

            <div className="p-3 bg-amber-950/40 border border-amber-800/60 rounded-md text-amber-200 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <div>
                <p className="font-semibold">Copy this secret now.</p>
                <p className="text-[11px] text-amber-300/80 mt-0.5">
                  In adherence to security policy, this raw HMAC secret is shown exactly once and will never be displayed again.
                  The secret is encrypted at rest to sign future outgoing payloads.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1">
                HMAC-SHA256 Signing Secret (64 hex characters):
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={revealedSecret}
                  className="w-full bg-slate-950 border border-surface-border rounded px-3 py-2 text-xs font-mono text-accent select-all focus:outline-none"
                />
                <button
                  onClick={() => copyToClipboard(revealedSecret)}
                  className="px-3 py-2 bg-accent hover:bg-accent/90 text-slate-900 font-medium text-xs rounded font-mono flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  {copiedSecret ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setRevealedSecret(null)}
                className="px-4 py-1.5 text-xs font-mono rounded bg-surface-elevated text-slate-200 hover:bg-slate-700 border border-surface-border font-medium"
              >
                I Have Stored the Secret Securely
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELIVERIES MODAL */}
      {selectedWebhook && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface border border-surface-border rounded-lg max-w-3xl w-full p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-surface-border pb-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-100 font-mono flex items-center gap-2">
                  <FileText className="w-4 h-4 text-accent" />
                  Delivery History — {selectedWebhook.name}
                </h3>
                <p className="text-xs font-mono text-slate-400 mt-0.5 truncate max-w-lg">
                  {selectedWebhook.url}
                </p>
              </div>
              <button
                onClick={() => setSelectedWebhook(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-surface-border">
              {loadingDeliveries ? (
                <div className="p-8 text-center text-xs font-mono text-slate-500 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Loading delivery attempts...
                </div>
              ) : deliveries.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 font-mono">
                  No delivery attempts recorded for this webhook yet.
                </div>
              ) : (
                deliveries.map((del) => (
                  <div key={del.id} className="py-3 px-1 space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            del.success
                              ? "bg-emerald-950/60 text-emerald-300 border border-emerald-800/60"
                              : "bg-rose-950/60 text-rose-300 border border-rose-800/60"
                          }`}
                        >
                          {del.statusCode ? `HTTP ${del.statusCode}` : del.success ? "Success" : "Error"}
                        </span>
                        <span className="text-slate-200 font-semibold">{del.event}</span>
                      </div>
                      <span className="text-slate-400 text-[11px]">
                        {new Date(del.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
                      <span>Duration: {del.durationMs ?? 0}ms</span>
                      <span>•</span>
                      <span>Attempts: {del.attempts}</span>
                      {del.error && (
                        <>
                          <span>•</span>
                          <span className="text-rose-400 truncate max-w-sm">
                            Error: {del.error}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-surface-border shrink-0">
              <button
                onClick={() => setSelectedWebhook(null)}
                className="px-3 py-1.5 text-xs font-mono rounded bg-surface-elevated text-slate-300 hover:text-slate-100 border border-surface-border"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
