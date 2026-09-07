"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Terminal,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Trash2,
  Radio,
  ArrowDownCircle,
} from "lucide-react";

export interface ScanEventItem {
  id: string;
  ts: string | Date;
  message: string;
  level: "info" | "warn" | "error" | string;
  step?: string | null;
}

interface TerminalDrawerProps {
  events: ScanEventItem[];
  status?: string;
  isLive?: boolean;
  className?: string;
  defaultExpanded?: boolean;
  onClear?: () => void;
}

export function TerminalDrawer({
  events,
  status = "queued",
  isLive = true,
  className = "",
  defaultExpanded = true,
  onClear,
}: TerminalDrawerProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll logic
  useEffect(() => {
    if (autoScroll && isExpanded && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [events, autoScroll, isExpanded]);

  const handleCopy = async () => {
    try {
      const text = events
        .map((e) => {
          const time = new Date(e.ts).toLocaleTimeString();
          const step = e.step ? `[${e.step.toUpperCase()}]` : "";
          const level = `[${e.level.toUpperCase()}]`;
          return `${time} ${level} ${step} ${e.message}`;
        })
        .join("\n");
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy log:", err);
    }
  };

  // Find latest active step
  const latestEvent = events.length > 0 ? events[events.length - 1] : null;
  const currentStep = latestEvent?.step ? latestEvent.step.toUpperCase() : null;

  return (
    <div
      className={`rounded-xl border border-slate-800 bg-[#090d16] shadow-2xl overflow-hidden transition-all duration-200 ${className}`}
    >
      {/* Terminal Header Bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-[#0d121f] border-b border-slate-800 select-none">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-red-500/80 inline-block"></span>
            <span className="h-3 w-3 rounded-full bg-amber-500/80 inline-block"></span>
            <span className="h-3 w-3 rounded-full bg-emerald-500/80 inline-block"></span>
          </div>

          <div className="h-4 w-[1px] bg-slate-800 mx-1"></div>

          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <span className="font-mono text-xs font-semibold text-slate-200 tracking-wide">
              TERMINAL STREAM
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-400 font-mono">
              {events.length} logs
            </span>
          </div>

          {currentStep && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-md bg-cyan-950/60 text-cyan-400 border border-cyan-800/60 font-mono uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse"></span>
              {currentStep}
            </span>
          )}

          {isLive && status === "running" && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 font-mono">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              LIVE
            </span>
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setAutoScroll(!autoScroll)}
            title={autoScroll ? "Disable auto-scroll" : "Enable auto-scroll"}
            className={`px-2 py-1 rounded text-[11px] font-mono flex items-center gap-1 transition-colors ${
              autoScroll
                ? "bg-cyan-950/70 text-cyan-400 border border-cyan-800/50"
                : "bg-slate-900 text-slate-400 hover:text-slate-300 border border-slate-800"
            }`}
          >
            <ArrowDownCircle className="w-3 h-3" />
            <span className="hidden md:inline">Scroll</span>
          </button>

          {events.length > 0 && (
            <button
              onClick={handleCopy}
              className="px-2 py-1 rounded text-[11px] font-mono text-slate-300 bg-slate-900 hover:bg-slate-800 border border-slate-800 flex items-center gap-1 transition-colors"
              title="Copy terminal logs"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-slate-400" />
                  <span className="hidden md:inline">Copy</span>
                </>
              )}
            </button>
          )}

          {onClear && events.length > 0 && (
            <button
              onClick={onClear}
              className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-slate-900 transition-colors"
              title="Clear terminal display"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-900 rounded transition-colors"
            title={isExpanded ? "Collapse terminal" : "Expand terminal"}
          >
            {isExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Terminal Body */}
      {isExpanded && (
        <div
          ref={scrollRef}
          className="p-4 max-h-96 min-h-48 overflow-y-auto font-mono text-xs text-slate-300 space-y-1 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent"
        >
          {events.length === 0 ? (
            <div className="py-8 text-center text-slate-500 flex flex-col items-center gap-2 select-none">
              <Radio className="w-5 h-5 text-slate-600 animate-pulse" />
              <span>Waiting for scan events from pipeline worker...</span>
            </div>
          ) : (
            events.map((e, idx) => {
              const timeStr = new Date(e.ts).toLocaleTimeString();
              const levelNorm = (e.level || "info").toLowerCase();

              let levelColor = "text-sky-400";
              let levelBadge = "INFO";
              if (levelNorm === "warn") {
                levelColor = "text-amber-400";
                levelBadge = "WARN";
              } else if (levelNorm === "error") {
                levelColor = "text-rose-400";
                levelBadge = "ERR";
              }

              return (
                <div
                  key={e.id || idx}
                  className="flex items-start gap-2.5 leading-relaxed hover:bg-slate-900/40 px-1.5 py-0.5 rounded transition-colors font-mono"
                >
                  <span className="text-slate-600 select-none text-[11px] shrink-0 font-mono">
                    {timeStr}
                  </span>

                  <span
                    className={`text-[10px] font-bold px-1 py-0.2 rounded font-mono shrink-0 select-none ${levelColor}`}
                  >
                    [{levelBadge}]
                  </span>

                  {e.step && (
                    <span className="text-slate-500 select-none text-[11px] shrink-0 font-mono">
                      [{e.step}]
                    </span>
                  )}

                  <span className="text-slate-300 break-all font-mono">
                    {e.message}
                  </span>
                </div>
              );
            })
          )}

          {/* Blinking prompt line when running */}
          {(status === "running" || status === "queued") && (
            <div className="flex items-center gap-2 pt-1 text-slate-500 font-mono select-none">
              <span className="text-cyan-500/80">wraithjs&gt;</span>
              <span className="animate-pulse text-cyan-400 font-bold">_</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
