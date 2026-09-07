"use client";

import React, { useState } from "react";
import {
  Bot,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  Server,
  Cloud,
  Ghost,
  ShieldCheck,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { AIProvider, PublicAIConfig } from "@wraithjs/shared";

const DEFAULT_AI_MODELS: Record<AIProvider, string> = {
  ollama: "llama3",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-sonnet-20241022",
  gemini: "gemini-1.5-flash",
  grok: "grok-beta",
  openrouter: "openai/gpt-4o-mini",
};

const DEFAULT_AI_ENDPOINTS: Record<AIProvider, string> = {
  ollama: "http://localhost:11434",
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  grok: "https://api.x.ai/v1",
  openrouter: "https://openrouter.ai/api/v1",
};

interface AiProvidersClientProps {
  initialConfig: PublicAIConfig;
}

interface ProviderCard {
  id: AIProvider;
  name: string;
  tagline: string;
  isLocal: boolean;
  recommendedModels: string[];
}

const PROVIDERS: ProviderCard[] = [
  {
    id: "ollama",
    name: "Ollama (Local / Offline)",
    tagline: "Local LLM runtime. Zero external calls, zero API costs, 100% private.",
    isLocal: true,
    recommendedModels: ["llama3", "mistral", "qwen2.5", "deepseek-r1:8b"],
  },
  {
    id: "openai",
    name: "OpenAI",
    tagline: "Industry standard models including GPT-4o and GPT-4o-mini.",
    isLocal: false,
    recommendedModels: ["gpt-4o-mini", "gpt-4o"],
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    tagline: "High-reasoning intelligence with Claude 3.5 Sonnet and Haiku.",
    isLocal: false,
    recommendedModels: ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    tagline: "Fast, generous context window via Gemini 1.5 Flash and Pro.",
    isLocal: false,
    recommendedModels: ["gemini-1.5-flash", "gemini-1.5-pro", "gemini-2.0-flash"],
  },
  {
    id: "grok",
    name: "xAI Grok",
    tagline: "xAI intelligence with Grok-beta and Grok-2.",
    isLocal: false,
    recommendedModels: ["grok-beta", "grok-2"],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    tagline: "Multi-provider gateway to dozens of open-source and proprietary models.",
    isLocal: false,
    recommendedModels: ["openai/gpt-4o-mini", "anthropic/claude-3.5-sonnet", "meta-llama/llama-3.1-70b-instruct"],
  },
];

export function AiProvidersClient({ initialConfig }: AiProvidersClientProps) {
  const [provider, setProvider] = useState<AIProvider>(initialConfig.provider || "ollama");
  const [enabled, setEnabled] = useState<boolean>(initialConfig.enabled ?? false);
  const [ghostModeEnabled, setGhostModeEnabled] = useState<boolean>(initialConfig.ghostModeEnabled ?? false);
  const [endpoint, setEndpoint] = useState<string>(initialConfig.endpoint || DEFAULT_AI_ENDPOINTS[initialConfig.provider || "ollama"]);
  const [model, setModel] = useState<string>(initialConfig.model || DEFAULT_AI_MODELS[initialConfig.provider || "ollama"]);
  const [apiKey, setApiKey] = useState<string>("");
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [hasStoredKey, setHasStoredKey] = useState<boolean>(initialConfig.hasApiKey);
  const [maskedKey, setMaskedKey] = useState<string>(initialConfig.maskedApiKey || "");

  // Status feedback states
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const selectedProviderMeta = PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0];

  const handleSelectProvider = (newProvider: AIProvider) => {
    setProvider(newProvider);
    setTestResult(null);
    setSaveSuccess(false);
    setSaveError(null);

    // If changing provider, switch to provider defaults if matching old provider default
    const oldDefaultEndpoint = DEFAULT_AI_ENDPOINTS[provider];
    if (endpoint === oldDefaultEndpoint || !endpoint) {
      setEndpoint(DEFAULT_AI_ENDPOINTS[newProvider]);
    }
    const oldDefaultModel = DEFAULT_AI_MODELS[provider];
    if (model === oldDefaultModel || !model) {
      setModel(DEFAULT_AI_MODELS[newProvider]);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/internal/settings/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model,
          endpoint,
          apiKey: apiKey.trim() || undefined,
        }),
      });
      const data = await res.json();
      setTestResult({
        success: data.success,
        message: data.message || (data.success ? "Connection successful!" : "Connection failed."),
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setTestResult({
        success: false,
        message: `Network error: ${errMsg}`,
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    try {
      const res = await fetch("/api/internal/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model,
          endpoint,
          enabled,
          ghostModeEnabled,
          apiKey: apiKey !== "" ? apiKey.trim() : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save AI configuration");
      }

      setSaveSuccess(true);
      if (data.config) {
        setHasStoredKey(data.config.hasApiKey);
        setMaskedKey(data.config.maskedApiKey || "");
      }
      setApiKey(""); // Clear form state after encryption
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setSaveError(errMsg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-surface-border">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <Bot className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-100 font-mono tracking-tight">
              AI Security Intelligence
            </h1>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                enabled
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-slate-800 text-slate-400 border-slate-700"
              }`}
            >
              {enabled ? "ACTIVE" : "DISABLED"}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-mono">
            Provider-agnostic triage engine: local Ollama or BYO key for OpenAI, Claude, Gemini, Grok, & OpenRouter.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 cursor-pointer select-none bg-surface-raised px-3 py-1.5 rounded-lg border border-surface-border">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="rounded border-slate-700 text-cyan-500 focus:ring-cyan-500/20 bg-surface w-4 h-4 cursor-pointer"
            />
            <span className="text-xs font-mono font-medium text-slate-200">
              Enable AI Triage
            </span>
          </label>
        </div>
      </div>

      {/* Provider Selector Grid */}
      <div className="space-y-3">
        <label className="text-xs font-mono text-slate-400 uppercase tracking-wider block font-semibold">
          1. Select Intelligence Provider
        </label>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PROVIDERS.map((p) => {
            const isSelected = provider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectProvider(p.id)}
                className={`p-4 rounded-xl text-left transition-all border font-mono relative overflow-hidden ${
                  isSelected
                    ? "bg-cyan-950/20 border-cyan-500/50 shadow-lg shadow-cyan-950/30 ring-1 ring-cyan-500/30"
                    : "bg-surface border-surface-border hover:border-slate-700 hover:bg-surface-raised"
                }`}
              >
                {isSelected && (
                  <div className="absolute top-0 right-0 w-8 h-8 flex items-center justify-center bg-cyan-500/10 text-cyan-400 rounded-bl-lg border-b border-l border-cyan-500/20">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                )}
                <div className="flex items-center gap-2 mb-1.5">
                  {p.isLocal ? (
                    <Server className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Cloud className="w-4 h-4 text-cyan-400 shrink-0" />
                  )}
                  <span className="text-sm font-bold text-slate-200 truncate">
                    {p.name}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                  {p.tagline}
                </p>
                <div className="mt-3 flex items-center gap-1.5">
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded border uppercase font-mono ${
                      p.isLocal
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : "bg-purple-500/10 text-purple-400 border-purple-500/20"
                    }`}
                  >
                    {p.isLocal ? "Local Offline" : "Cloud BYO Key"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Configuration Form */}
      <form onSubmit={handleSave} className="space-y-6">
        <div className="p-6 rounded-xl bg-surface border border-surface-border space-y-6 font-mono">
          <div className="flex items-center justify-between pb-3 border-b border-surface-border">
            <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              Configure {selectedProviderMeta.name}
            </h3>
            <span className="text-xs text-slate-500">
              Encrypted at rest with AES-256-GCM
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Endpoint Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-300 font-semibold block">
                  Base API Endpoint:
                </label>
                <button
                  type="button"
                  onClick={() => setEndpoint(DEFAULT_AI_ENDPOINTS[provider])}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                >
                  <RefreshCw className="w-2.5 h-2.5" />
                  Default
                </button>
              </div>
              <input
                type="text"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder={DEFAULT_AI_ENDPOINTS[provider]}
                className="w-full px-3 py-2 rounded-lg bg-black border border-surface-border text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500/50"
              />
              <p className="text-[11px] text-slate-500">
                Default: <code className="text-slate-400">{DEFAULT_AI_ENDPOINTS[provider]}</code>
              </p>
            </div>

            {/* Model Input */}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 font-semibold block">
                Model Identifier:
              </label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={DEFAULT_AI_MODELS[provider]}
                className="w-full px-3 py-2 rounded-lg bg-black border border-surface-border text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500/50"
              />
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                <span className="text-[10px] text-slate-500">Suggestions:</span>
                {selectedProviderMeta.recommendedModels.map((rec) => (
                  <button
                    key={rec}
                    type="button"
                    onClick={() => setModel(rec)}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-surface-raised hover:bg-slate-800 border border-slate-750 text-slate-300 hover:text-cyan-300 transition-colors"
                  >
                    {rec}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* API Key Input (Encrypted at rest) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-300 font-semibold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                API Key {selectedProviderMeta.isLocal ? "(Optional for Local Ollama)" : "(Required for Cloud)"}:
              </label>
              {hasStoredKey && (
                <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  Key Configured ({maskedKey})
                </span>
              )}
            </div>

            <div className="relative">
              <input
                type={showApiKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  hasStoredKey
                    ? "•••••••••••••••••••••••• (Leave blank to keep existing key)"
                    : "Paste your API key here..."
                }
                className="w-full pl-3 pr-10 py-2 rounded-lg bg-black border border-surface-border text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500/50"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors"
              >
                {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
              <span>
                Hard Gate Rule #8: Encrypted at rest via AES-256-GCM. Never logged or exposed unmasked.
              </span>
              {hasStoredKey && (
                <button
                  type="button"
                  onClick={() => setApiKey("")}
                  className="text-amber-400/80 hover:text-amber-400"
                >
                  Clear Key
                </button>
              )}
            </div>
          </div>

          {/* Ghost AI Mode Toggle */}
          <div className="p-4 rounded-lg bg-[#0a0d14] border border-slate-850 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Ghost className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-bold text-slate-200">
                  Ghost AI Mode (Secondary Triage & Deobfuscation)
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed max-w-xl">
                Executes a post-scan secondary triage pass to synthesize an executive risk summary, rank all discovered findings by real-world impact, and provide deobfuscation advice.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={ghostModeEnabled}
                onChange={(e) => setGhostModeEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
            </label>
          </div>

          {/* Connection Test Banner Feedback */}
          {testResult && (
            <div
              className={`p-3.5 rounded-lg border text-xs font-mono flex items-start gap-2.5 ${
                testResult.success
                  ? "bg-emerald-950/30 border-emerald-500/40 text-emerald-300"
                  : "bg-rose-950/30 border-rose-500/40 text-rose-300"
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {testResult.success ? "Connection Successful" : "Connection Failed"}
                </div>
                <div className="text-[11px] text-slate-300 leading-relaxed">
                  {testResult.message}
                </div>
              </div>
            </div>
          )}

          {/* Save Feedback Alerts */}
          {saveSuccess && (
            <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>AI settings successfully saved and credentials encrypted at rest.</span>
            </div>
          )}
          {saveError && (
            <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
              <span>Error saving settings: {saveError}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-between pt-2 border-t border-surface-border">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-850 border border-slate-750 text-slate-200 text-xs font-mono transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isTesting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  Testing Connection...
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                  Test Connection
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-black font-semibold text-xs font-mono transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-md shadow-cyan-950/50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Configuration"
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Rules & Privacy Architecture Callout */}
      <div className="p-5 rounded-xl bg-surface border border-surface-border space-y-3 font-mono">
        <h4 className="text-xs font-bold text-slate-300 flex items-center gap-2 uppercase tracking-wider">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          WraithJS AI Architecture & Security Guarantees
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-400 leading-relaxed">
          <div className="p-3 rounded-lg bg-black/40 border border-slate-850 space-y-1">
            <span className="font-semibold text-slate-200 block">Rule #8: AES-256-GCM</span>
            <span>All provider API keys are encrypted at rest with your unique instance key. Never logged or exposed.</span>
          </div>
          <div className="p-3 rounded-lg bg-black/40 border border-slate-850 space-y-1">
            <span className="font-semibold text-slate-200 block">Rule #4: Masked by Default</span>
            <span>Prompts never transmit plaintext secrets to any model. Only category metadata and redacted tokens are sent.</span>
          </div>
          <div className="p-3 rounded-lg bg-black/40 border border-slate-850 space-y-1">
            <span className="font-semibold text-slate-200 block">Rules #11 & #12: Purely Additive</span>
            <span>WraithJS works 100% offline. AI features enrich findings on demand and never block or fail scans.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
