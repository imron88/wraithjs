import React from "react";

export type StatusType = "queued" | "running" | "completed" | "failed" | string;

interface StatusPillProps {
  status: StatusType;
  className?: string;
}

export function StatusPill({ status, className = "" }: StatusPillProps) {
  const norm = status.toLowerCase();

  if (norm === "running") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-sky-950/60 text-sky-400 border border-sky-800/60 ${className}`}
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-500"></span>
        </span>
        Running
      </span>
    );
  }

  if (norm === "completed") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-950/60 text-emerald-400 border border-emerald-800/60 ${className}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
        Completed
      </span>
    );
  }

  if (norm === "failed") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-950/60 text-red-400 border border-red-800/60 ${className}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-red-400"></span>
        Failed
      </span>
    );
  }

  if (norm === "cancelled") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-950/60 text-amber-400 border border-amber-800/60 ${className}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
        Cancelled
      </span>
    );
  }

  // Queued / Pending / Default
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800/70 text-slate-400 border border-slate-700/60 ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-slate-500"></span>
      {status ? status.charAt(0).toUpperCase() + status.slice(1) : "Queued"}
    </span>
  );
}
