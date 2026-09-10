"use client";

import React, { useState, useMemo } from "react";
import {
  ShieldAlert,
  Key,
  Globe,
  Cloud,
  FileCode,
  Layers,
  MapPin,
  ExternalLink,
  ChevronRight,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Info,
} from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RedactedValue } from "@/components/ui/RedactedValue";

export interface ProfileFindingItem {
  id: string;
  category: string;
  severity: string;
  confidence: string;
  redactedValue: string;
  fileLine?: string | null;
  rawSnippet?: string | null;
  metadata?: string | null;
  status: string;
  createdAt: string | Date;
}

interface AttackSurfaceProfileProps {
  findings: ProfileFindingItem[];
  scanId?: string;
  target?: string;
  onFindingClick?: (finding: ProfileFindingItem) => void;
  onRevealRequest: (findingId: string) => Promise<string>;
}

export type SurfaceCategory =
  | "all"
  | "secrets"
  | "endpoints"
  | "cloud"
  | "dns"
  | "exposures"
  | "favicons"
  | "appmap";

export function AttackSurfaceProfile({
  findings,
  scanId,
  target,
  onFindingClick,
  onRevealRequest,
}: AttackSurfaceProfileProps) {
  const [selectedCategory, setSelectedCategory] = useState<SurfaceCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Categorize findings into the 7 primary surface dimensions
  const categorized = useMemo(() => {
    const secrets: ProfileFindingItem[] = [];
    const endpoints: ProfileFindingItem[] = [];
    const cloud: ProfileFindingItem[] = [];
    const dns: ProfileFindingItem[] = [];
    const exposures: ProfileFindingItem[] = [];
    const favicons: ProfileFindingItem[] = [];
    const appmap: ProfileFindingItem[] = [];

    for (const f of findings) {
      const cat = f.category.toLowerCase();
      if (
        cat.includes("secret") ||
        cat.includes("saas") ||
        cat.includes("cloud keys") ||
        cat.includes("token") ||
        cat.includes("entropy")
      ) {
        secrets.push(f);
      } else if (cat.includes("endpoint") || cat === "hidden endpoint") {
        endpoints.push(f);
      } else if (cat.includes("cloud-storage") || cat.includes("bucket")) {
        cloud.push(f);
      } else if (
        cat.includes("subdomain") ||
        cat.includes("takeover") ||
        cat.includes("dns") ||
        cat.includes("axfr")
      ) {
        dns.push(f);
      } else if (cat.includes("exposure") || cat.includes("misconfiguration")) {
        exposures.push(f);
      } else if (cat.includes("cluster") || cat.includes("favicon")) {
        favicons.push(f);
      } else if (cat.includes("application-map") || cat.includes("appmap")) {
        appmap.push(f);
      } else {
        // Default to secrets / assets based on severity
        secrets.push(f);
      }
    }

    return { secrets, endpoints, cloud, dns, exposures, favicons, appmap };
  }, [findings]);

  // Filter list based on selected tab and search
  const filteredFindings = useMemo(() => {
    let list: ProfileFindingItem[] = [];
    if (selectedCategory === "all") list = findings;
    else if (selectedCategory === "secrets") list = categorized.secrets;
    else if (selectedCategory === "endpoints") list = categorized.endpoints;
    else if (selectedCategory === "cloud") list = categorized.cloud;
    else if (selectedCategory === "dns") list = categorized.dns;
    else if (selectedCategory === "exposures") list = categorized.exposures;
    else if (selectedCategory === "favicons") list = categorized.favicons;
    else if (selectedCategory === "appmap") list = categorized.appmap;

    if (!searchQuery.trim()) return list;

    const q = searchQuery.toLowerCase();
    return list.filter(
      (f) =>
        f.redactedValue.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        (f.fileLine && f.fileLine.toLowerCase().includes(q))
    );
  }, [selectedCategory, findings, categorized, searchQuery]);

  // Severity counts across all findings
  const criticalCount = findings.filter((f) => f.severity === "critical").length;
  const highCount = findings.filter((f) => f.severity === "high").length;
  const mediumCount = findings.filter((f) => f.severity === "medium").length;
  const infoCount = findings.filter((f) => f.severity === "info" || f.severity === "low").length;

  return (
    <div className="space-y-6">
      {/* Attack Surface Summary Banner */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-[#0a101d] to-slate-900 border border-surface-border shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
              <h2 className="text-sm font-bold text-slate-100 font-mono uppercase tracking-wider">
                Unified Attack Surface Profile
              </h2>
            </div>
            <p className="text-xs text-slate-400 font-mono mt-1">
              Correlating discovered secrets, API endpoints, cloud storage, DNS pointers, exposures, favicon clusters, and role maps.
            </p>
          </div>

          {/* Severity Score Pill */}
          <div className="flex items-center gap-2 font-mono text-xs">
            {criticalCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-red-950/40 text-red-400 border border-red-500/30 font-bold">
                {criticalCount} Critical
              </span>
            )}
            {highCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-orange-950/40 text-orange-400 border border-orange-500/30 font-bold">
                {highCount} High
              </span>
            )}
            {mediumCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-950/40 text-amber-400 border border-amber-500/30">
                {mediumCount} Medium
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-cyan-950/40 text-cyan-400 border border-cyan-500/30">
              {infoCount} Info / Inventory
            </span>
          </div>
        </div>

        {/* 7 Surface Dimensions Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mt-5">
          {/* 1. Secrets */}
          <button
            type="button"
            onClick={() => setSelectedCategory("secrets")}
            className={`p-3 rounded-xl border text-left transition-all ${
              selectedCategory === "secrets"
                ? "bg-cyan-950/30 border-cyan-500 shadow-md shadow-cyan-950/40"
                : "bg-surface border-surface-border hover:border-surface-border/80"
            }`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <Key className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-[10px] font-mono text-slate-500">Secrets</span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-100">
              {categorized.secrets.length}
            </div>
          </button>

          {/* 2. Endpoints */}
          <button
            type="button"
            onClick={() => setSelectedCategory("endpoints")}
            className={`p-3 rounded-xl border text-left transition-all ${
              selectedCategory === "endpoints"
                ? "bg-cyan-950/30 border-cyan-500 shadow-md shadow-cyan-950/40"
                : "bg-surface border-surface-border hover:border-surface-border/80"
            }`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-[10px] font-mono text-slate-500">Routes</span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-100">
              {categorized.endpoints.length}
            </div>
          </button>

          {/* 3. Cloud Buckets */}
          <button
            type="button"
            onClick={() => setSelectedCategory("cloud")}
            className={`p-3 rounded-xl border text-left transition-all ${
              selectedCategory === "cloud"
                ? "bg-cyan-950/30 border-cyan-500 shadow-md shadow-cyan-950/40"
                : "bg-surface border-surface-border hover:border-surface-border/80"
            }`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <Cloud className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-[10px] font-mono text-slate-500">Buckets</span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-100">
              {categorized.cloud.length}
            </div>
          </button>

          {/* 4. DNS / Takeovers */}
          <button
            type="button"
            onClick={() => setSelectedCategory("dns")}
            className={`p-3 rounded-xl border text-left transition-all ${
              selectedCategory === "dns"
                ? "bg-cyan-950/30 border-cyan-500 shadow-md shadow-cyan-950/40"
                : "bg-surface border-surface-border hover:border-surface-border/80"
            }`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <MapPin className="w-3.5 h-3.5 text-rose-400" />
              <span className="text-[10px] font-mono text-slate-500">DNS/CNAME</span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-100">
              {categorized.dns.length}
            </div>
          </button>

          {/* 5. Exposures */}
          <button
            type="button"
            onClick={() => setSelectedCategory("exposures")}
            className={`p-3 rounded-xl border text-left transition-all ${
              selectedCategory === "exposures"
                ? "bg-cyan-950/30 border-cyan-500 shadow-md shadow-cyan-950/40"
                : "bg-surface border-surface-border hover:border-surface-border/80"
            }`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <FileCode className="w-3.5 h-3.5 text-purple-400" />
              <span className="text-[10px] font-mono text-slate-500">Exposures</span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-100">
              {categorized.exposures.length}
            </div>
          </button>

          {/* 6. Favicon Clusters */}
          <button
            type="button"
            onClick={() => setSelectedCategory("favicons")}
            className={`p-3 rounded-xl border text-left transition-all ${
              selectedCategory === "favicons"
                ? "bg-cyan-950/30 border-cyan-500 shadow-md shadow-cyan-950/40"
                : "bg-surface border-surface-border hover:border-surface-border/80"
            }`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[10px] font-mono text-slate-500">Favicons</span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-100">
              {categorized.favicons.length}
            </div>
          </button>

          {/* 7. Application Map */}
          <button
            type="button"
            onClick={() => setSelectedCategory("appmap")}
            className={`p-3 rounded-xl border text-left transition-all ${
              selectedCategory === "appmap"
                ? "bg-cyan-950/30 border-cyan-500 shadow-md shadow-cyan-950/40"
                : "bg-surface border-surface-border hover:border-surface-border/80"
            }`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <Layers className="w-3.5 h-3.5 text-teal-400" />
              <span className="text-[10px] font-mono text-slate-500">App Map</span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-100">
              {categorized.appmap.length}
            </div>
          </button>
        </div>
      </div>

      {/* Surface Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-mono text-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={`px-3 py-1.5 rounded-lg border transition ${
              selectedCategory === "all"
                ? "bg-cyan-500 text-neutral-950 font-bold border-cyan-400"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            All Findings ({findings.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory("secrets")}
            className={`px-2.5 py-1.5 rounded-lg border transition ${
              selectedCategory === "secrets"
                ? "bg-amber-500/20 text-amber-300 font-bold border-amber-500/50"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            Secrets ({categorized.secrets.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory("endpoints")}
            className={`px-2.5 py-1.5 rounded-lg border transition ${
              selectedCategory === "endpoints"
                ? "bg-cyan-500/20 text-cyan-300 font-bold border-cyan-500/50"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            Routes ({categorized.endpoints.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory("cloud")}
            className={`px-2.5 py-1.5 rounded-lg border transition ${
              selectedCategory === "cloud"
                ? "bg-blue-500/20 text-blue-300 font-bold border-blue-500/50"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            Cloud Buckets ({categorized.cloud.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory("dns")}
            className={`px-2.5 py-1.5 rounded-lg border transition ${
              selectedCategory === "dns"
                ? "bg-rose-500/20 text-rose-300 font-bold border-rose-500/50"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            DNS ({categorized.dns.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory("exposures")}
            className={`px-2.5 py-1.5 rounded-lg border transition ${
              selectedCategory === "exposures"
                ? "bg-purple-500/20 text-purple-300 font-bold border-purple-500/50"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            Exposures ({categorized.exposures.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory("favicons")}
            className={`px-2.5 py-1.5 rounded-lg border transition ${
              selectedCategory === "favicons"
                ? "bg-emerald-500/20 text-emerald-300 font-bold border-emerald-500/50"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            Favicons ({categorized.favicons.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedCategory("appmap")}
            className={`px-2.5 py-1.5 rounded-lg border transition ${
              selectedCategory === "appmap"
                ? "bg-teal-500/20 text-teal-300 font-bold border-teal-500/50"
                : "bg-surface border-surface-border text-slate-400 hover:text-slate-200"
            }`}
          >
            App Map ({categorized.appmap.length})
          </button>
        </div>

        {/* Search Filter */}
        <div className="relative min-w-[200px]">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter surface findings..."
            className="w-full pl-3 pr-8 py-1.5 text-xs rounded-lg bg-surface border border-surface-border text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 font-mono"
          />
        </div>
      </div>

      {/* Unified Findings Table with Category Badges & Detail Clicks */}
      <div className="rounded-xl border border-surface-border bg-surface overflow-hidden">
        {filteredFindings.length === 0 ? (
          <div className="p-12 text-center text-xs font-mono text-slate-500">
            No findings match the selected surface dimension or search filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-[#0a0d14] text-slate-400 border-b border-surface-border">
                <tr>
                  <th className="py-2.5 px-4 font-semibold w-24">Severity</th>
                  <th className="py-2.5 px-4 font-semibold w-36">Category</th>
                  <th className="py-2.5 px-4 font-semibold">Evidence / Secret (Masked)</th>
                  <th className="py-2.5 px-4 font-semibold w-48">Location / Route</th>
                  <th className="py-2.5 px-4 font-semibold w-12 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {filteredFindings.map((finding) => {
                  let categoryBadgeColor = "bg-slate-900 text-slate-400 border-slate-700";
                  const cat = finding.category.toLowerCase();
                  if (cat.includes("secret") || cat.includes("token")) {
                    categoryBadgeColor = "bg-amber-950/40 text-amber-400 border-amber-500/30";
                  } else if (cat.includes("endpoint")) {
                    categoryBadgeColor = "bg-cyan-950/40 text-cyan-400 border-cyan-500/30";
                  } else if (cat.includes("bucket") || cat.includes("cloud-storage")) {
                    categoryBadgeColor = "bg-blue-950/40 text-blue-400 border-blue-500/30";
                  } else if (cat.includes("takeover") || cat.includes("dns")) {
                    categoryBadgeColor = "bg-rose-950/40 text-rose-400 border-rose-500/30";
                  } else if (cat.includes("exposure") || cat.includes("misconfiguration")) {
                    categoryBadgeColor = "bg-purple-950/40 text-purple-400 border-purple-500/30";
                  } else if (cat.includes("cluster") || cat.includes("favicon")) {
                    categoryBadgeColor = "bg-emerald-950/40 text-emerald-400 border-emerald-500/30";
                  } else if (cat.includes("application-map")) {
                    categoryBadgeColor = "bg-teal-950/40 text-teal-400 border-teal-500/30";
                  }

                  return (
                    <tr
                      key={finding.id}
                      className="hover:bg-slate-900/40 transition-colors cursor-pointer"
                      onClick={() => onFindingClick && onFindingClick(finding)}
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <SeverityBadge severity={finding.severity as any} />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${categoryBadgeColor}`}
                        >
                          {finding.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 max-w-sm" onClick={(e) => e.stopPropagation()}>
                        <RedactedValue
                          redacted={finding.redactedValue}
                          onRevealRequest={() => onRevealRequest(finding.id)}
                        />
                      </td>
                      <td className="py-2.5 px-4 text-slate-400 truncate max-w-xs text-[11px]">
                        {finding.fileLine || "—"}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <ChevronRight className="w-4 h-4 text-slate-500 inline-block" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
