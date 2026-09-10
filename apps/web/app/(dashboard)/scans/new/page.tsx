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
  FileCode,
  ListFilter,
  Upload,
  CheckCircle2,
} from "lucide-react";

type TargetIntakeTab = "single" | "bulk" | "file" | "urls" | "subdomains";

export default function NewScanPage() {
  const router = useRouter();

  // Intake mode tab
  const [tab, setTab] = useState<TargetIntakeTab>("single");

  // Inputs
  const [target, setTarget] = useState("");
  const [bulkTargets, setBulkTargets] = useState("");
  const [urlList, setUrlList] = useState("");
  const [subdomainList, setSubdomainList] = useState("");
  const [rootDomainInput, setRootDomainInput] = useState("");
  const [uploadedFile, setUploadedFile] = useState<{ name: string; content: string } | null>(null);

  // Scan config
  const [mode, setMode] = useState<"domain" | "deep" | "smart">("domain");
  const [ports, setPorts] = useState("");
  const [ipv6Enabled, setIpv6Enabled] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [roleCredentials, setRoleCredentials] = useState<
    Array<{ roleName: string; headerName: string; headerValue: string }>
  >([]);
  const [appMapBaseUrl, setAppMapBaseUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = (event.target?.result as string) || "";
      setUploadedFile({
        name: file.name,
        content,
      });
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      let bodyPayload: Record<string, unknown> = {
        mode,
        ports: ports.trim() || undefined,
        ipv6Enabled,
      };

      const validRoles = roleCredentials.filter((r) => r.roleName.trim() && r.headerValue.trim());
      if (validRoles.length > 0) {
        bodyPayload.roleCredentials = validRoles;
        if (appMapBaseUrl.trim()) {
          bodyPayload.appMapBaseUrl = appMapBaseUrl.trim();
        }
      }

      if (tab === "single") {
        if (!target.trim()) {
          throw new Error("Please enter a valid target domain, URL, or host:port");
        }
        bodyPayload = {
          ...bodyPayload,
          targetKind: "domain",
          target: target.trim(),
        };
      } else if (tab === "bulk") {
        const lines = bulkTargets
          .split(/[\r\n]+/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length === 0) {
          throw new Error("Please enter at least one target for bulk scanning");
        }
        if (lines.length > 50) {
          throw new Error("Bulk scan limit exceeded (maximum 50 targets per batch)");
        }
        bodyPayload = {
          ...bodyPayload,
          targetKind: "bulk",
          targets: lines,
        };
      } else if (tab === "file") {
        if (!uploadedFile || !uploadedFile.content) {
          throw new Error("Please select a valid .js, .txt, or .json file to analyze");
        }
        bodyPayload = {
          ...bodyPayload,
          targetKind: "file",
          filename: uploadedFile.name,
          content: uploadedFile.content,
        };
      } else if (tab === "urls") {
        const lines = urlList
          .split(/[\r\n]+/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length === 0) {
          throw new Error("Please enter at least one URL");
        }
        bodyPayload = {
          ...bodyPayload,
          targetKind: "url-list",
          urls: lines,
        };
      } else if (tab === "subdomains") {
        const lines = subdomainList
          .split(/[\r\n,]+/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length === 0) {
          throw new Error("Please enter at least one external subdomain or upload a list");
        }
        bodyPayload = {
          ...bodyPayload,
          targetKind: "subdomain-list",
          subdomains: lines,
          rootDomain: rootDomainInput.trim() || undefined,
        };
      }

      const res = await fetch("/api/internal/scans", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(bodyPayload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to launch scan");
      }

      if (data.bulk && data.scanId) {
        router.push(`/scans/${data.scanId}`);
      } else if (data.scanId) {
        router.push(`/scans/${data.scanId}`);
      } else {
        router.push("/scans");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred";
      setError(message);
      setLoading(false);
    }
  };

  const handleApplyPreset = (val: string, p = "", isIpv6 = false) => {
    setTab("single");
    setTarget(val);
    if (p) setPorts(p);
    if (isIpv6) setIpv6Enabled(true);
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
              Launch client-side attack surface discovery, bulk scans, file analysis, or custom ports.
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
        {/* Step 1: Target Intake Mode Selector */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono flex items-center justify-between">
            <span>1. Target Intake Mode</span>
            <span className="text-[11px] text-slate-500 lowercase font-normal">Select intake format</span>
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <button
              type="button"
              onClick={() => setTab("single")}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all ${
                tab === "single"
                  ? "bg-cyan-950/30 border-cyan-500 text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                  : "bg-surface border-surface-border text-slate-400 hover:border-surface-border/80"
              }`}
            >
              <Globe className="w-4 h-4" />
              <span className="text-xs font-semibold font-mono">Single Domain</span>
              <span className="text-[10px] text-slate-500">Domain or host:port</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("subdomains")}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all ${
                tab === "subdomains"
                  ? "bg-cyan-950/30 border-cyan-500 text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                  : "bg-surface border-surface-border text-slate-400 hover:border-surface-border/80"
              }`}
            >
              <Server className="w-4 h-4" />
              <span className="text-xs font-semibold font-mono">Subdomains</span>
              <span className="text-[10px] text-slate-500">Import subfinder / amass</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("bulk")}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all ${
                tab === "bulk"
                  ? "bg-cyan-950/30 border-cyan-500 text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                  : "bg-surface border-surface-border text-slate-400 hover:border-surface-border/80"
              }`}
            >
              <Layers className="w-4 h-4" />
              <span className="text-xs font-semibold font-mono">Bulk Targets</span>
              <span className="text-[10px] text-slate-500">Batch up to 50</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("file")}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all ${
                tab === "file"
                  ? "bg-cyan-950/30 border-cyan-500 text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                  : "bg-surface border-surface-border text-slate-400 hover:border-surface-border/80"
              }`}
            >
              <FileCode className="w-4 h-4" />
              <span className="text-xs font-semibold font-mono">File Upload</span>
              <span className="text-[10px] text-slate-500">Analyze .js, .txt, .json</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("urls")}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all ${
                tab === "urls"
                  ? "bg-cyan-950/30 border-cyan-500 text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                  : "bg-surface border-surface-border text-slate-400 hover:border-surface-border/80"
              }`}
            >
              <ListFilter className="w-4 h-4" />
              <span className="text-xs font-semibold font-mono">URL List</span>
              <span className="text-[10px] text-slate-500">Direct script links</span>
            </button>
          </div>

          {/* Dynamic Intake Form Content */}
          <div className="mt-4">
            {tab === "single" && (
              <div className="space-y-2">
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="example.com, https://app.example.com:8443, or [::1]:3095"
                    className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-surface border border-surface-border text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-mono transition-all"
                  />
                </div>
                {/* Quick Presets */}
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 flex-wrap">
                  <span>Quick Test Targets:</span>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset("http://127.0.0.1:3095", "3095")}
                    className="text-cyan-400 hover:underline"
                  >
                    127.0.0.1:3095
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset("http://[::1]:3095", "3095", true)}
                    className="text-cyan-400 hover:underline"
                  >
                    IPv6 [::1]:3095
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset("http://127.0.0.1:3098", "3098")}
                    className="text-emerald-400 hover:underline"
                  >
                    Clean Fixture
                  </button>
                </div>
              </div>
            )}

            {tab === "subdomains" && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] text-slate-400 font-mono mb-1 block">
                    Primary Target Domain (Optional Root Domain Label)
                  </label>
                  <input
                    type="text"
                    value={rootDomainInput}
                    onChange={(e) => setRootDomainInput(e.target.value)}
                    placeholder="e.g. example.com (leave blank to infer from list)"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-surface border border-surface-border text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 font-mono"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 font-mono mb-1 block">
                    Paste Subdomain List (one per line, from subfinder / amass / gobuster)
                  </label>
                  <textarea
                    rows={6}
                    value={subdomainList}
                    onChange={(e) => setSubdomainList(e.target.value)}
                    placeholder="Enter discovered subdomains (e.g.):&#10;api.example.com&#10;admin.example.com&#10;staging-cdn.example.com&#10;dev-bucket.example.com"
                    className="w-full p-3 text-xs rounded-xl bg-surface border border-surface-border text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-mono transition-all"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 font-mono">
                    Imported: {subdomainList.split(/[\r\n,]+/).filter((l) => l.trim()).length} Subdomain(s)
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-surface-border hover:border-surface-border/80 text-xs font-mono text-slate-300 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Upload .txt list</span>
                    <input
                      type="file"
                      accept=".txt,.list"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            setSubdomainList((ev.target?.result as string) || "");
                          };
                          reader.readAsText(f);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            )}

            {tab === "bulk" && (
              <div className="space-y-2">
                <textarea
                  rows={5}
                  value={bulkTargets}
                  onChange={(e) => setBulkTargets(e.target.value)}
                  placeholder="Enter one target per line (e.g.):&#10;example.com&#10;api.example.com:8443&#10;127.0.0.1:3095&#10;[::1]:3095"
                  className="w-full p-3 text-xs rounded-xl bg-surface border border-surface-border text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-mono transition-all"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                  <span>
                    Detected: {bulkTargets.split(/[\r\n]+/).filter((l) => l.trim()).length} target(s)
                  </span>
                  <span>Max cap: 50 targets per batch</span>
                </div>
              </div>
            )}

            {tab === "file" && (
              <div className="space-y-3">
                <div className="border-2 border-dashed border-neutral-800 rounded-xl p-6 text-center hover:border-cyan-500/60 transition-colors">
                  <input
                    type="file"
                    id="file-upload"
                    accept=".js,.txt,.json,.map"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center gap-2">
                    <Upload className="w-8 h-8 text-cyan-400" />
                    <span className="text-xs font-mono font-medium text-slate-200">
                      {uploadedFile ? uploadedFile.name : "Click to select or drag & drop JavaScript bundle"}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      Accepts .js, .txt, .json up to 10MB (analyzed offline)
                    </span>
                  </label>
                </div>
                {uploadedFile && (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-cyan-950/20 border border-cyan-800/40 text-xs font-mono text-cyan-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Loaded: {uploadedFile.name} ({Math.round(uploadedFile.content.length / 1024)} KB)</span>
                  </div>
                )}
              </div>
            )}

            {tab === "urls" && (
              <div className="space-y-2">
                <textarea
                  rows={5}
                  value={urlList}
                  onChange={(e) => setUrlList(e.target.value)}
                  placeholder="Enter one JavaScript or page URL per line (e.g.):&#10;https://example.com/assets/app.bundle.js&#10;https://example.com/vendor.js"
                  className="w-full p-3 text-xs rounded-xl bg-surface border border-surface-border text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-mono transition-all"
                />
                <span className="text-[11px] text-slate-500 font-mono block">
                  Detected: {urlList.split(/[\r\n]+/).filter((l) => l.trim()).length} URL(s)
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Step 2: Scan Mode Cards */}
        <div className="space-y-3">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono flex items-center justify-between">
            <span>2. Scan Engine Mode</span>
            <span className="text-[11px] text-slate-500 lowercase font-normal">Execution strategy</span>
          </label>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Domain Recon */}
            <div
              onClick={() => setMode("domain")}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                mode === "domain"
                  ? "bg-cyan-950/20 border-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.15)]"
                  : "bg-surface border-surface-border hover:border-surface-border/80"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="p-2 rounded-lg bg-cyan-950/40 text-cyan-400">
                  <Search className="w-4 h-4" />
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-elevated text-slate-400">
                  Passive + Live
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 font-mono">Domain Recon</h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                10-source passive discovery, live-host probing, static script crawling, and secret detection.
              </p>
            </div>

            {/* Deep Scan */}
            <div
              onClick={() => setMode("deep")}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                mode === "deep"
                  ? "bg-rose-950/20 border-rose-500 shadow-[0_0_15px_rgba(244,63,94,0.15)]"
                  : "bg-surface border-surface-border hover:border-surface-border/80"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="p-2 rounded-lg bg-rose-950/40 text-rose-400">
                  <Zap className="w-4 h-4" />
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-elevated text-slate-400">
                  Playwright Deep
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 font-mono">Deep Scan</h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Dynamic headless browser crawling for SPA chunks, lazy-loaded modules, and client routes.
              </p>
            </div>

            {/* Smart Target */}
            <div
              onClick={() => setMode("smart")}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                mode === "smart"
                  ? "bg-purple-950/20 border-purple-500 shadow-[0_0_15px_rgba(168,85,247,0.15)]"
                  : "bg-surface border-surface-border hover:border-surface-border/80"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="p-2 rounded-lg bg-purple-950/40 text-purple-400">
                  <Sparkles className="w-4 h-4" />
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-elevated text-slate-400">
                  Adaptive AI
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-100 font-mono">Smart Target</h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Adaptive asset clustering with automated confidence ranking and high-value target priority.
              </p>
            </div>
          </div>
        </div>

        {/* Step 3: Advanced Options (Collapsible) */}
        <div className="rounded-xl border border-surface-border bg-surface overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-slate-300 font-mono hover:bg-surface-elevated/50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <span>Advanced Probing Options (Ports, Dual-Stack IPv6)</span>
            </div>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="p-5 border-t border-surface-border space-y-4 bg-surface-elevated/20">
              <div>
                <label className="text-xs font-medium text-slate-300 font-mono block mb-1.5">
                  Custom Probe Ports
                </label>
                <input
                  type="text"
                  value={ports}
                  onChange={(e) => setPorts(e.target.value)}
                  placeholder="e.g. 80, 443, 8080, 8443, 3000, 3095"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-surface border border-surface-border text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 font-mono"
                />
                <span className="text-[10px] text-slate-500 font-mono mt-1 block">
                  Comma-separated list of ports to probe for live HTTP/HTTPS services.
                </span>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <input
                  type="checkbox"
                  id="ipv6"
                  checked={ipv6Enabled}
                  onChange={(e) => setIpv6Enabled(e.target.checked)}
                  className="w-4 h-4 rounded bg-surface border-surface-border text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0"
                />
                <label htmlFor="ipv6" className="text-xs font-medium text-slate-300 font-mono cursor-pointer">
                  Enable IPv6 Resolution (AAAA DNS records and [::1] targets)
                </label>
              </div>

              {/* Authenticated Application Surface Mapping (Phase 17) */}
              <div className="pt-4 border-t border-surface-border/60 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-semibold text-slate-200 font-mono block">
                      Role Credentials (Authenticated Application Mapping)
                    </label>
                    <span className="text-[10px] text-slate-500 font-mono block">
                      Supply session cookies or authorization tokens for roles you own. Encrypted at rest (AES-256-GCM), discarded post-scan.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRoleCredentials([
                        ...roleCredentials,
                        { roleName: "", headerName: "Authorization", headerValue: "" },
                      ])
                    }
                    className="px-2.5 py-1 rounded bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-400 border border-cyan-500/30 text-[11px] font-mono transition"
                  >
                    + Add Role
                  </button>
                </div>

                {roleCredentials.length > 0 && (
                  <div className="space-y-2">
                    {roleCredentials.map((role, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-lg bg-surface border border-surface-border flex flex-col md:flex-row gap-2 items-start md:items-center"
                      >
                        <input
                          type="text"
                          value={role.roleName}
                          onChange={(e) => {
                            const updated = [...roleCredentials];
                            updated[idx].roleName = e.target.value;
                            setRoleCredentials(updated);
                          }}
                          placeholder="Role (e.g. admin, user)"
                          className="w-full md:w-1/4 px-2.5 py-1.5 text-xs rounded bg-surface-elevated border border-surface-border text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
                        />
                        <input
                          type="text"
                          value={role.headerName}
                          onChange={(e) => {
                            const updated = [...roleCredentials];
                            updated[idx].headerName = e.target.value;
                            setRoleCredentials(updated);
                          }}
                          placeholder="Header (e.g. Cookie, Authorization)"
                          className="w-full md:w-1/4 px-2.5 py-1.5 text-xs rounded bg-surface-elevated border border-surface-border text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
                        />
                        <input
                          type="password"
                          value={role.headerValue}
                          onChange={(e) => {
                            const updated = [...roleCredentials];
                            updated[idx].headerValue = e.target.value;
                            setRoleCredentials(updated);
                          }}
                          placeholder="Token / Cookie Value"
                          className="w-full md:flex-1 px-2.5 py-1.5 text-xs rounded bg-surface-elevated border border-surface-border text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setRoleCredentials(roleCredentials.filter((_, i) => i !== idx));
                          }}
                          className="text-xs text-rose-400 hover:text-rose-300 font-mono px-2 py-1"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Submit Button */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-mono font-bold text-xs flex items-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.3)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
                <span>Queueing Scan...</span>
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
