"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Globe,
  Radio,
  ShieldAlert,
  ShieldCheck,
  FileCode2,
  Bug,
  Clock,
  StopCircle,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  RefreshCw,
  Search,
  ExternalLink,
} from "lucide-react";
import { StatusPill } from "@/components/ui/StatusPill";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RedactedValue } from "@/components/ui/RedactedValue";
import { TerminalDrawer, ScanEventItem } from "@/components/scans/TerminalDrawer";

interface ScanTarget {
  id: string;
  value: string;
  kind: string;
  ports?: string | null;
  ipv6Enabled: boolean;
}

interface FindingItem {
  id: string;
  category: string;
  severity: string;
  confidence: string;
  redactedValue: string;
  fileLine?: string | null;
  createdAt: string | Date;
}

interface ScanData {
  id: string;
  targetId: string;
  mode: string;
  status: string;
  startedAt?: string | Date | null;
  finishedAt?: string | Date | null;
  wafFingerprint?: string | null;
  totalSubdomains: number;
  aliveSubdomains: number;
  jsFilesCrawled: number;
  findingsCount: number;
  error?: string | null;
  target: ScanTarget;
}

interface ScanDetailClientProps {
  initialScan: ScanData;
  initialEvents: ScanEventItem[];
  initialFindings: FindingItem[];
}

const PIPELINE_STEPS = [
  { key: "enumerate", label: "Enumerate Subdomains" },
  { key: "filter", label: "Probe Live Hosts" },
  { key: "crawl", label: "Crawl JS Assets" },
  { key: "detect", label: "Detect Secrets & AST" },
  { key: "endpoints", label: "Extract Endpoints" },
  { key: "done", label: "Scan Complete" },
];

export function ScanDetailClient({
  initialScan,
  initialEvents,
  initialFindings,
}: ScanDetailClientProps) {
  const [scan, setScan] = useState<ScanData>(initialScan);
  const [events, setEvents] = useState<ScanEventItem[]>(initialEvents);
  const [findings, setFindings] = useState<FindingItem[]>(initialFindings);
  const [cancelling, setCancelling] = useState(false);
  const [elapsedTime, setElapsedTime] = useState<string>("00:00");
  const eventSourceRef = useRef<EventSource | null>(null);

  // Compute active step from latest event
  const latestStep = events.length > 0 ? events[events.length - 1]?.step : null;

  // Live timer
  useEffect(() => {
    const isRunning = scan.status === "running" || scan.status === "queued";
    if (!isRunning) {
      if (scan.startedAt && scan.finishedAt) {
        const start = new Date(scan.startedAt).getTime();
        const end = new Date(scan.finishedAt).getTime();
        const secs = Math.max(0, Math.floor((end - start) / 1000));
        const m = String(Math.floor(secs / 60)).padStart(2, "0");
        const s = String(secs % 60).padStart(2, "0");
        setElapsedTime(`${m}:${s}`);
      }
      return;
    }

    const startTs = scan.startedAt ? new Date(scan.startedAt).getTime() : Date.now();
    const interval = setInterval(() => {
      const now = Date.now();
      const secs = Math.max(0, Math.floor((now - startTs) / 1000));
      const m = String(Math.floor(secs / 60)).padStart(2, "0");
      const s = String(secs % 60).padStart(2, "0");
      setElapsedTime(`${m}:${s}`);
    }, 1000);

    return () => clearInterval(interval);
  }, [scan.status, scan.startedAt, scan.finishedAt]);

  // Connect to SSE stream
  useEffect(() => {
    // If already finished, no need to open SSE
    if (["completed", "failed", "cancelled"].includes(scan.status)) {
      return;
    }

    const sseUrl = `/api/internal/scans/${scan.id}/events`;
    const es = new EventSource(sseUrl);
    eventSourceRef.current = es;

    es.addEventListener("scan_event", (e) => {
      try {
        const eventData = JSON.parse(e.data) as ScanEventItem;
        setEvents((prev) => {
          if (prev.some((item) => item.id === eventData.id)) {
            return prev;
          }
          return [...prev, eventData];
        });

        // If event indicates detection, refresh findings
        if (eventData.step === "detect" || eventData.step === "endpoints" || eventData.step === "done") {
          fetchFindings();
        }
      } catch (err) {
        console.error("Failed to parse scan_event:", err);
      }
    });

    es.addEventListener("scan_status", (e) => {
      try {
        const statusData = JSON.parse(e.data);
        setScan((prev) => ({
          ...prev,
          ...statusData,
        }));
      } catch (err) {
        console.error("Failed to parse scan_status:", err);
      }
    });

    es.addEventListener("terminal", (e) => {
      try {
        const terminalData = JSON.parse(e.data);
        setScan((prev) => ({
          ...prev,
          status: terminalData.status,
          finishedAt: terminalData.finishedAt,
        }));
        fetchFindings();
        es.close();
      } catch (err) {
        console.error("Failed to parse terminal event:", err);
      }
    });

    es.onerror = () => {
      // EventSource auto-reconnects on drop
    };

    return () => {
      es.close();
      eventSourceRef.current = null;
    };
  }, [scan.id, scan.status]);

  const fetchFindings = async () => {
    try {
      const res = await fetch(`/api/internal/scans/${scan.id}`);
      if (res.ok) {
        const data = await res.json();
        if (data.scan && Array.isArray(data.scan.findings)) {
          setFindings(data.scan.findings);
        }
      }
    } catch {
      // non-blocking
    }
  };

  const handleCancelScan = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/internal/scans/${scan.id}/cancel`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        setScan((prev) => ({
          ...prev,
          status: "cancelled",
          finishedAt: data.scan?.finishedAt || new Date().toISOString(),
        }));
        if (eventSourceRef.current) {
          eventSourceRef.current.close();
        }
      }
    } catch (err) {
      console.error("Failed to cancel scan:", err);
    } finally {
      setCancelling(false);
    }
  };

  const handleReveal = async (findingId: string): Promise<string> => {
    const res = await fetch(`/api/internal/findings/${findingId}/reveal`, {
      method: "POST",
    });
    if (!res.ok) throw new Error("Failed to reveal secret");
    const data = await res.json();
    return data.revealed;
  };

  const isTerminal = ["completed", "failed", "cancelled"].includes(scan.status);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Top Breadcrumb & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <Link href="/" className="hover:text-slate-200 transition-colors">
              Overview
            </Link>
            <span>/</span>
            <Link href="/scans" className="hover:text-slate-200 transition-colors">
              Scans
            </Link>
            <span>/</span>
            <span className="text-cyan-400 font-semibold">{scan.id.slice(0, 10)}</span>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <h1 className="text-xl font-bold text-slate-100 font-mono tracking-tight flex items-center gap-2">
              <Globe className="w-5 h-5 text-cyan-400" />
              {scan.target.value}
            </h1>
            <StatusPill status={scan.status} />
          </div>
        </div>

        {/* Header Action Badges & Buttons */}
        <div className="flex items-center flex-wrap gap-2.5">
          {/* Mode Badge */}
          <span className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-xs font-mono text-slate-300">
            Mode: <strong className="text-slate-100 capitalize">{scan.mode}</strong>
          </span>

          {/* WAF Badge */}
          <span className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-xs font-mono text-slate-300">
            WAF:{" "}
            <strong
              className={
                scan.wafFingerprint && scan.wafFingerprint !== "None Detected"
                  ? "text-purple-400"
                  : "text-slate-400"
              }
            >
              {scan.wafFingerprint || "None Detected"}
            </strong>
          </span>

          {/* Elapsed Timer */}
          <span className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-xs font-mono text-slate-300 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{elapsedTime}</span>
          </span>

          {/* Cancel Button */}
          {!isTerminal && (
            <button
              onClick={handleCancelScan}
              disabled={cancelling}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-950/40 hover:bg-red-900/60 border border-red-800/60 text-red-300 font-mono text-xs transition-colors disabled:opacity-50"
            >
              <StopCircle className="w-3.5 h-3.5 text-red-400" />
              <span>{cancelling ? "Cancelling..." : "Cancel Scan"}</span>
            </button>
          )}

          {isTerminal && (
            <Link
              href="/scans/new"
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-800/60 text-cyan-300 font-mono text-xs transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>New Scan</span>
            </Link>
          )}
        </div>
      </div>

      {/* 4 Real-time Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Candidate Subdomains */}
        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">Candidate Hosts</span>
            <Globe className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {scan.totalSubdomains}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Passive OSINT & CT discovery
          </p>
        </div>

        {/* Live Responsive Hosts */}
        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">Alive Hosts</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {scan.aliveSubdomains}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            HTTP/HTTPS responsive probes
          </p>
        </div>

        {/* Crawled JS Assets */}
        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">JS Bundles Crawled</span>
            <FileCode2 className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {scan.jsFilesCrawled}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Static & dynamic script assets
          </p>
        </div>

        {/* Discovered Findings */}
        <div className="p-5 rounded-xl bg-surface border border-surface-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-mono">Findings Detected</span>
            <Bug className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100">
            {scan.findingsCount}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Secrets, tokens & hidden routes
          </p>
        </div>
      </div>

      {/* Pipeline Step Tracker */}
      <div className="p-5 rounded-xl bg-surface border border-surface-border">
        <div className="text-xs font-semibold text-slate-300 font-mono uppercase tracking-wider mb-4">
          Pipeline Execution Progress
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {PIPELINE_STEPS.map((step, idx) => {
            const isActive = latestStep === step.key && !isTerminal;
            const isFinished =
              isTerminal && scan.status === "completed"
                ? true
                : events.some((e) => e.step === step.key);

            return (
              <div
                key={step.key}
                className={`p-3 rounded-lg border text-center transition-all ${
                  isActive
                    ? "bg-cyan-950/40 border-cyan-500/80 shadow-md shadow-cyan-950/40"
                    : isFinished
                    ? "bg-slate-900/60 border-slate-800 text-slate-300"
                    : "bg-[#090d16] border-slate-900 text-slate-600"
                }`}
              >
                <div className="flex items-center justify-center gap-1.5 mb-1">
                  <span className="text-[10px] font-mono text-slate-500">
                    0{idx + 1}
                  </span>
                  {isActive ? (
                    <span className="h-2 w-2 rounded-full bg-cyan-400 animate-ping" />
                  ) : isFinished ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
                  )}
                </div>
                <div
                  className={`text-[11px] font-mono font-medium truncate ${
                    isActive
                      ? "text-cyan-300"
                      : isFinished
                      ? "text-slate-200"
                      : "text-slate-600"
                  }`}
                >
                  {step.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Discovered Findings Preview */}
      <div className="rounded-xl border border-surface-border bg-surface overflow-hidden">
        <div className="px-5 py-3.5 border-b border-surface-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-slate-100 font-mono">
              Live Findings Feed
            </h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-900 text-slate-400 border border-slate-800">
              {findings.length} detected
            </span>
          </div>

          <Link
            href="/findings"
            className="text-xs font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
          >
            <span>All Findings</span>
            <ExternalLink className="w-3 h-3" />
          </Link>
        </div>

        {findings.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-slate-500">
            {isTerminal
              ? "Zero findings discovered on this target."
              : "Scanning in progress... Discovered findings will appear here in real-time."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-[#0a0d14] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Severity</th>
                  <th className="py-2.5 px-4 font-semibold">Category</th>
                  <th className="py-2.5 px-4 font-semibold">Evidence / Secret</th>
                  <th className="py-2.5 px-4 font-semibold">Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850">
                {findings.map((finding) => (
                  <tr
                    key={finding.id}
                    className="hover:bg-slate-900/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <SeverityBadge severity={finding.severity} />
                    </td>
                    <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap font-medium">
                      {finding.category}
                    </td>
                    <td className="py-2.5 px-4 max-w-xs truncate">
                      <RedactedValue
                        redacted={finding.redactedValue}
                        onRevealRequest={() => handleReveal(finding.id)}
                      />
                    </td>
                    <td className="py-2.5 px-4 text-slate-400 truncate max-w-xs text-[11px]">
                      {finding.fileLine || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Terminal Drawer (Live Activity Stream) */}
      <div>
        <TerminalDrawer
          events={events}
          status={scan.status}
          isLive={!isTerminal}
          onClear={() => setEvents([])}
        />
      </div>
    </div>
  );
}
