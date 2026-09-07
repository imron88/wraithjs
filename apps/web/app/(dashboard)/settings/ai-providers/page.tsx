import React from "react";
import { Bot } from "lucide-react";

export default function AiProvidersPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-surface-border pb-4">
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2 font-mono">
          <Bot className="w-5 h-5 text-accent" />
          Settings — AI Security Intelligence
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Select and configure optional AI providers (Ollama local or BYO cloud API key encrypted at rest).
        </p>
      </div>
      <div className="p-8 rounded-lg bg-surface border border-surface-border text-center text-xs text-slate-400">
        AI provider configuration (Ollama, OpenAI, Anthropic, Gemini, Grok, OpenRouter) will be implemented in Phase 9.
      </div>
    </div>
  );
}
