"use client";

import React, { useState } from "react";
import { ShieldX, X, AlertTriangle } from "lucide-react";

interface IgnoreModalProps {
  findingId: string;
  findingCategory: string;
  redactedValue: string;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (findingId: string, reason: string) => Promise<void>;
}

const PRESET_REASONS = [
  "Known False Positive",
  "Test / Example Value",
  "Accepted Risk",
  "Boilerplate / Third-party Library",
  "Other",
];

export function IgnoreModal({
  findingId,
  findingCategory,
  redactedValue,
  isOpen,
  onClose,
  onConfirm,
}: IgnoreModalProps) {
  const [selectedPreset, setSelectedPreset] = useState(PRESET_REASONS[0]);
  const [customNote, setCustomNote] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    let finalReason = selectedPreset || "Known False Positive";
    if (selectedPreset === "Other" && customNote.trim()) {
      finalReason = customNote.trim();
    } else if (customNote.trim()) {
      finalReason = `${selectedPreset} — ${customNote.trim()}`;
    }

    try {
      await onConfirm(findingId, finalReason);
      onClose();
    } catch (err) {
      console.error("Failed to ignore finding:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="w-full max-w-md rounded-xl bg-[#090d16] border border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#0d121f]">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-amber-950/50 border border-amber-800/40 text-amber-400">
              <ShieldX className="w-4 h-4" />
            </div>
            <h3 className="font-mono text-sm font-semibold text-slate-100">
              Ignore Finding (Mark False Positive)
            </h3>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 rounded-lg bg-[#0a0d14] border border-slate-850 space-y-1 font-mono text-xs">
            <div className="text-slate-400">
              Category: <span className="text-slate-200 font-semibold">{findingCategory}</span>
            </div>
            <div className="text-slate-400">
              Value: <span className="text-slate-300">{redactedValue}</span>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300 font-mono">
              Select Reason:
            </label>
            <div className="space-y-1.5">
              {PRESET_REASONS.map((preset) => (
                <label
                  key={preset}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs font-mono cursor-pointer transition-colors ${
                    selectedPreset === preset
                      ? "bg-amber-950/30 border-amber-600/60 text-amber-300"
                      : "bg-[#0a0d14] border-slate-800 text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <input
                    type="radio"
                    name="preset-reason"
                    value={preset}
                    checked={selectedPreset === preset}
                    onChange={() => setSelectedPreset(preset)}
                    className="text-amber-500 focus:ring-0 focus:ring-offset-0 bg-[#090d16] border-slate-700"
                  />
                  <span>{preset}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1 font-mono">
              Additional Notes (optional):
            </label>
            <textarea
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g., Verified harmless client-side mock key"
              rows={2}
              className="w-full px-3 py-2 rounded-lg bg-[#0a0d14] border border-slate-800 text-slate-200 font-mono text-xs focus:outline-none focus:border-amber-500 placeholder:text-slate-600"
            />
          </div>

          <p className="text-[11px] text-slate-500 font-mono flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500/80 shrink-0 mt-0.5" />
            <span>
              Ignored findings will be excluded from reports, webhook alerts, and active triage counts, but retained for historical records.
            </span>
          </p>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-850 text-slate-300 font-mono text-xs transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-mono font-bold text-xs transition-colors shadow-lg shadow-amber-950/40 disabled:opacity-50"
            >
              {loading ? "Ignoring..." : "Confirm Ignore"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
