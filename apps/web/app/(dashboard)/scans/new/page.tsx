"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Globe,
  Radio,
  Zap,
  Search,
  Sliders,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Play,
  Server,
  Layers,
  Sparkles,
} from "lucide-react";

export default function NewScanPage() {
  const router = useRouter();

  const [target, setTarget] = useState("");
  const [mode, setMode] = useState<"domain" | "deep" | "smart">("domain");
  const [ports, setPorts] = useState("");
  const [ipv6Enabled, setIpv6Enabled] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim()) {
      setError("Please enter a valid target domain or URL");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/internal/scans", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          target: target.trim(),
          mode,
          ports: ports.trim() || undefined,
          ipv6Enabled,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to launch scan");
      }

      // Redirect to live progress page
      router.push(`/scans/${data.scanId}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred";
      setError(message);
      setLoading(false);
    }
  };

  const handleApplyPreset = (val: string, p = "") => {
    setTarget(val);
    if (p) setPorts(p);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      {/* Header */}
      <div className="border-b border-surface-border pb-5">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-cyan-950/40 border border-cyan-800/40 text-cyan-400">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-100 font-mono tracking-tight">
              New Scan — Smart Target Selection
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Launch client-side attack surface discovery, deep JS crawling, and secret detection.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-800/50 flex items-start gap-3 text-red-300 text-xs">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to start scan</p>
            <p className="text-red-400/90 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Mode Selector Cards */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
            1. Select Scan Mode
          </label>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Domain Mode */}
            <div
              onClick={() => setMode("domain")}
              className={`relative p-5 rounded-xl border cursor-pointer transition-all ${
                mode === "domain"
                  ? "bg-cyan-950/20 border-cyan-500/80 shadow-lg shadow-cyan-950/30 ring-1 ring-cyan-500/50"
                  : "bg-surface border-surface-border hover:border-slate-700 hover:bg-slate-900/30"
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="p-2 rounded-lg bg-cyan-950/50 text-cyan-400 border border-cyan-800/40">
                  <Zap className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800/40">
                  Fast
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 font-mono">
                Domain Recon
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Fast sweep combining 10 OSINT sources, live probing, and static bundle crawling.
              </p>
              <div className="mt-4 pt-3 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 space-y-1">
                <div>Depth: <span className="text-slate-200">2 levels</span></div>
                <div>Max URLs: <span className="text-slate-200">1,000 JS</span></div>
              </div>
            </div>

            {/* Deep Mode */}
            <div
              onClick={() => setMode("deep")}
              className={`relative p-5 rounded-xl border cursor-pointer transition-all ${
                mode === "deep"
                  ? "bg-purple-950/20 border-purple-500/80 shadow-lg shadow-purple-950/30 ring-1 ring-purple-500/50"
                  : "bg-surface border-surface-border hover:border-slate-700 hover:bg-slate-900/30"
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="p-2 rounded-lg bg-purple-950/50 text-purple-400 border border-purple-800/40">
                  <Layers className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-purple-950 text-purple-400 border border-purple-800/40">
                  Thorough
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 font-mono">
                Deep Scan
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Exhaustive crawler extracting dynamic chunk imports, source maps, and AST literals.
              </p>
              <div className="mt-4 pt-3 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 space-y-1">
                <div>Depth: <span className="text-slate-200">5 levels</span></div>
                <div>Max URLs: <span className="text-slate-200">5,000 JS</span></div>
              </div>
            </div>

            {/* Smart Mode */}
            <div
              onClick={() => setMode("smart")}
              className={`relative p-5 rounded-xl border cursor-pointer transition-all ${
                mode === "smart"
                  ? "bg-emerald-950/20 border-emerald-500/80 shadow-lg shadow-emerald-950/30 ring-1 ring-emerald-500/50"
                  : "bg-surface border-surface-border hover:border-slate-700 hover:bg-slate-900/30"
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="p-2 rounded-lg bg-emerald-950/50 text-emerald-400 border border-emerald-800/40">
                  <Sparkles className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800/40">
                  Adaptive
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 font-mono">
                Smart Scan
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Balanced scan adapting crawl depth and delays based on discovered attack surface.
              </p>
              <div className="mt-4 pt-3 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 space-y-1">
                <div>Depth: <span className="text-slate-200">3 levels</span></div>
                <div>Max URLs: <span className="text-slate-200">2,500 JS</span></div>
              </div>
            </div>
          </div>
        </div>

        {/* Target Input Section */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
            2. Target Specification
          </label>

          <div className="p-6 rounded-xl bg-surface border border-surface-border space-y-4">
            <div>
              <label className="block text-xs text-slate-400 mb-2 font-mono">
                Target Domain or URL
              </label>
              <div className="relative">
                <Globe className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="e.g. example.com, app.example.com, or http://localhost:3099"
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0a0d14] border border-slate-800 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 placeholder:text-slate-600"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                Target can be a root domain, a specific subdomain, or a full HTTP/HTTPS URL.
              </p>
            </div>

            {/* Presets */}
            <div className="pt-2 border-t border-slate-800/70">
              <span className="text-[11px] font-mono text-slate-400 mr-2">
                Quick Presets:
              </span>
              <div className="inline-flex flex-wrap gap-2 mt-2 sm:mt-0">
                <button
                  type="button"
                  onClick={() => handleApplyPreset("http://localhost:3099", "3099")}
                  className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-cyan-400 font-mono text-[11px] transition-colors"
                >
                  Local Dirty Fixture (Port 3099)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset("http://localhost:3098", "3098")}
                  className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-mono text-[11px] transition-colors"
                >
                  Local Clean Fixture (Port 3098)
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Advanced Options Accordion */}
        <div className="rounded-xl border border-surface-border bg-surface overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="w-full flex items-center justify-between px-6 py-4 text-left text-xs font-semibold text-slate-300 font-mono hover:bg-slate-900/30 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-slate-400" />
              <span>Advanced Options</span>
              <span className="text-[10px] text-slate-500 font-normal">
                (Ports, IPv6 resolution)
              </span>
            </div>
            {showAdvanced ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showAdvanced && (
            <div className="px-6 pb-6 pt-2 border-t border-slate-800/80 space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-mono">
                  Custom Probe Ports (comma-separated)
                </label>
                <input
                  type="text"
                  value={ports}
                  onChange={(e) => setPorts(e.target.value)}
                  placeholder="80, 443, 8080, 8443, 3099"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0a0d14] border border-slate-800 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500 placeholder:text-slate-600"
                />
                <p className="text-[11px] text-slate-500 mt-1 font-mono">
                  Standard ports 80 and 443 are probed by default.
                </p>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <input
                  id="ipv6-toggle"
                  type="checkbox"
                  checked={ipv6Enabled}
                  onChange={(e) => setIpv6Enabled(e.target.checked)}
                  className="rounded bg-[#0a0d14] border-slate-800 text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0 h-4 w-4"
                />
                <label
                  htmlFor="ipv6-toggle"
                  className="text-xs text-slate-300 font-mono cursor-pointer"
                >
                  Enable IPv6 Resolution (Dual-stack A & AAAA DNS probing)
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Submit Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-border">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="px-4 py-2.5 rounded-lg border border-slate-800 bg-surface hover:bg-slate-900 text-slate-400 font-mono text-xs transition-colors"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-slate-950 font-bold font-mono text-xs transition-all shadow-lg shadow-cyan-950/50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                <span>Launching Scan...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Launch Scan</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
