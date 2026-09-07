"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  KeyRound,
  Plus,
  Copy,
  Check,
  Trash2,
  AlertTriangle,
  X,
  Shield,
  Clock,
  Activity,
} from "lucide-react";

interface ApiKeyEntry {
  id: string;
  name: string;
  prefix: string;
  rateLimitPerMin: number;
  rateLimitPerDay: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export default function ApiKeysClient() {
  const [keys, setKeys] = useState<ApiKeyEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState("");
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchKeys = useCallback(async () => {
    try {
      const res = await fetch("/api/internal/api-keys");
      const data = await res.json();
      if (data.success) {
        setKeys(data.keys);
      }
    } catch {
      // Handle error silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const handleCreate = async () => {
    if (!newKeyName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/internal/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newKeyName.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        setCreatedKey(data.key);
        setShowCreateModal(false);
        setShowKeyModal(true);
        setNewKeyName("");
        fetchKeys();
      }
    } catch {
      // Handle error silently
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      const res = await fetch(`/api/internal/api-keys/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        setShowRevokeModal(null);
        fetchKeys();
      }
    } catch {
      // Handle error silently
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(createdKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const formatDate = (d: string | null) => {
    if (!d) return "—";
    return new Date(d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const activeKeys = keys.filter((k) => !k.revokedAt);
  const revokedKeys = keys.filter((k) => k.revokedAt);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
            <KeyRound className="w-5 h-5 text-accent" />
            Settings — API Keys
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Create scoped REST API keys for <code className="text-accent/80">/api/v1/*</code> endpoints, CI/CD automation, and the CLI wrapper.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent/20 text-accent border border-accent/30 rounded-md hover:bg-accent/30 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Create API Key
        </button>
      </div>

      {/* Info Banner */}
      <div className="flex items-start gap-3 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
        <Shield className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
        <div className="text-xs text-blue-200/80 space-y-1">
          <p>API keys authenticate requests to <code className="text-blue-300">/api/v1/*</code> endpoints. Use <code className="text-blue-300">Authorization: Bearer wrth_...</code> header.</p>
          <p>Rate limits: <strong>60 req/min</strong>, <strong>1,000 req/day</strong> per key (configurable in <code className="text-blue-300">wraithjs.config.yaml</code>).</p>
        </div>
      </div>

      {/* Active Keys */}
      {loading ? (
        <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-500">
          Loading API keys...
        </div>
      ) : activeKeys.length === 0 ? (
        <div className="p-8 rounded-lg bg-surface border border-surface-border text-center space-y-3">
          <KeyRound className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-xs text-slate-400">No API keys created yet.</p>
          <p className="text-xs text-slate-500">
            Create one to start using the <code className="text-accent/60">/api/v1</code> REST API or the CLI wrapper.
          </p>
        </div>
      ) : (
        <div className="rounded-lg bg-surface border border-surface-border overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-surface-border bg-surface-hover/30">
                <th className="text-left px-4 py-2.5 text-slate-400 font-medium">Name</th>
                <th className="text-left px-4 py-2.5 text-slate-400 font-medium">Key Prefix</th>
                <th className="text-left px-4 py-2.5 text-slate-400 font-medium">Rate Limits</th>
                <th className="text-left px-4 py-2.5 text-slate-400 font-medium">Created</th>
                <th className="text-left px-4 py-2.5 text-slate-400 font-medium">Last Used</th>
                <th className="text-right px-4 py-2.5 text-slate-400 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {activeKeys.map((k) => (
                <tr key={k.id} className="border-b border-surface-border/50 hover:bg-surface-hover/20 transition-colors">
                  <td className="px-4 py-3 text-slate-200 font-medium">{k.name}</td>
                  <td className="px-4 py-3 font-mono text-accent/80">{k.prefix}•••••••</td>
                  <td className="px-4 py-3 text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Activity className="w-3 h-3" />
                      {k.rateLimitPerMin}/min · {k.rateLimitPerDay}/day
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-400">{formatDate(k.createdAt)}</td>
                  <td className="px-4 py-3 text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {k.lastUsedAt ? formatDate(k.lastUsedAt) : "Never"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setShowRevokeModal(k.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Revoked Keys */}
      {revokedKeys.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Revoked Keys</h2>
          <div className="rounded-lg bg-surface/50 border border-surface-border/50 overflow-hidden">
            <table className="w-full text-xs">
              <tbody>
                {revokedKeys.map((k) => (
                  <tr key={k.id} className="border-b border-surface-border/30 opacity-50">
                    <td className="px-4 py-2.5 text-slate-400 line-through">{k.name}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{k.prefix}•••••••</td>
                    <td className="px-4 py-2.5 text-slate-500">Revoked {formatDate(k.revokedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-surface border border-surface-border rounded-xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-accent" />
                Create API Key
              </h2>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-xs text-slate-400">Key Name</label>
              <input
                type="text"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="e.g. CI/CD Pipeline, CLI Local Dev"
                className="w-full px-3 py-2 text-xs bg-gray-900 border border-surface-border rounded-md text-slate-200 placeholder:text-slate-600 focus:border-accent/50 focus:outline-none"
                autoFocus
                onKeyDown={(e) => e.key === "Enter" && handleCreate()}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!newKeyName.trim() || creating}
                className="px-3 py-1.5 text-xs font-medium bg-accent/20 text-accent border border-accent/30 rounded-md hover:bg-accent/30 transition-colors disabled:opacity-40"
              >
                {creating ? "Creating..." : "Create Key"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Key Reveal Modal (shown once — Rule #7) */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-surface border border-surface-border rounded-xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-amber-400">
              <AlertTriangle className="w-5 h-5" />
              <h2 className="text-sm font-bold">Your API Key — Copy It Now</h2>
            </div>
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <p className="text-xs text-amber-200/80">
                This is the <strong>only time</strong> your API key will be shown in full. We store only a hash — you cannot retrieve it later. Copy and save it securely.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 text-xs bg-gray-900 border border-surface-border rounded-md text-green-400 font-mono overflow-x-auto select-all">
                {createdKey}
              </code>
              <button
                onClick={handleCopy}
                className="shrink-0 p-2 rounded-md bg-accent/20 text-accent border border-accent/30 hover:bg-accent/30 transition-colors"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => {
                  setShowKeyModal(false);
                  setCreatedKey("");
                }}
                className="px-3 py-1.5 text-xs font-medium bg-accent/20 text-accent border border-accent/30 rounded-md hover:bg-accent/30 transition-colors"
              >
                I&apos;ve Saved My Key
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      {showRevokeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-surface border border-surface-border rounded-xl p-6 w-full max-w-sm shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-red-400">
              <AlertTriangle className="w-5 h-5" />
              <h2 className="text-sm font-bold">Revoke API Key?</h2>
            </div>
            <p className="text-xs text-slate-400">
              This action is permanent. Any scripts or CI/CD pipelines using this key will stop working immediately.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowRevokeModal(null)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleRevoke(showRevokeModal)}
                className="px-3 py-1.5 text-xs font-medium bg-red-500/20 text-red-400 border border-red-500/30 rounded-md hover:bg-red-500/30 transition-colors"
              >
                Revoke Key
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
