import React from "react";

export type SeverityType = "critical" | "high" | "medium" | "low" | "info";

interface SeverityBadgeProps {
  severity: SeverityType | string;
  className?: string;
}

export function SeverityBadge({ severity, className = "" }: SeverityBadgeProps) {
  const norm = severity.toLowerCase() as SeverityType;

  const styleMap: Record<SeverityType, { bg: string; text: string; border: string }> = {
    critical: {
      bg: "bg-red-950/60",
      text: "text-red-400",
      border: "border-red-800/60",
    },
    high: {
      bg: "bg-rose-950/50",
      text: "text-rose-400",
      border: "border-rose-800/50",
    },
    medium: {
      bg: "bg-amber-950/60",
      text: "text-amber-400",
      border: "border-amber-700/50",
    },
    low: {
      bg: "bg-sky-950/50",
      text: "text-sky-400",
      border: "border-sky-800/50",
    },
    info: {
      bg: "bg-slate-900",
      text: "text-slate-400",
      border: "border-slate-700",
    },
  };

  const style = styleMap[norm] || styleMap.info;

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-medium uppercase tracking-wider border ${style.bg} ${style.text} ${style.border} ${className}`}
    >
      {severity}
    </span>
  );
}
