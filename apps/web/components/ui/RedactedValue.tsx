"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Copy, Check } from "lucide-react";

interface RedactedValueProps {
  redacted: string;
  revealed?: string;
  onRevealRequest?: () => Promise<string>;
  className?: string;
}

export function RedactedValue({
  redacted,
  revealed: initialRevealed,
  onRevealRequest,
  className = "",
}: RedactedValueProps) {
  const [isRevealed, setIsRevealed] = useState(false);
  const [revealedValue, setRevealedValue] = useState<string | null>(initialRevealed || null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (isRevealed) {
      setIsRevealed(false);
      return;
    }

    if (revealedValue) {
      setIsRevealed(true);
      return;
    }

    if (onRevealRequest) {
      setIsLoading(true);
      try {
        const val = await onRevealRequest();
        setRevealedValue(val);
        setIsRevealed(true);
      } catch (err) {
        console.error("Failed to reveal secret:", err);
      } finally {
        setIsLoading(false);
      }
    } else if (initialRevealed) {
      setRevealedValue(initialRevealed);
      setIsRevealed(true);
    }
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const textToCopy = isRevealed && revealedValue ? revealedValue : redacted;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const displayValue = isRevealed && revealedValue ? revealedValue : redacted;

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-950/80 border border-slate-800 text-xs font-mono select-all ${className}`}
    >
      <span
        className={`${
          isRevealed ? "text-amber-300 font-semibold" : "text-slate-400 tracking-wider"
        }`}
      >
        {displayValue}
      </span>

      <div className="flex items-center gap-0.5 ml-1 select-none">
        {(onRevealRequest || initialRevealed) && (
          <button
            type="button"
            onClick={handleToggle}
            disabled={isLoading}
            title={isRevealed ? "Mask secret" : "Click to reveal secret"}
            className="p-1 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800/80 transition-colors"
          >
            {isLoading ? (
              <span className="inline-block animate-spin h-3.5 w-3.5 border-2 border-slate-500 border-t-transparent rounded-full" />
            ) : isRevealed ? (
              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={handleCopy}
          title="Copy to clipboard"
          className="p-1 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800/80 transition-colors"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}
