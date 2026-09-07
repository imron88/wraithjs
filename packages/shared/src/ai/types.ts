export type AIProvider = "ollama" | "openai" | "anthropic" | "gemini" | "grok" | "openrouter";

export interface AIConfig {
  provider: AIProvider;
  model: string;
  endpoint?: string;
  enabled: boolean;
  ghostModeEnabled?: boolean;
  apiKey?: string; // in-memory only, never persisted unencrypted
}

export interface PublicAIConfig {
  provider: AIProvider;
  model: string;
  endpoint?: string;
  enabled: boolean;
  ghostModeEnabled?: boolean;
  hasApiKey: boolean;
  maskedApiKey?: string;
}

export interface FindingInput {
  id: string;
  category: string;
  severity: string;
  confidence: string;
  redactedValue: string;
  fileLine?: string | null;
  rawSnippet?: string | null;
}

export interface FindingAnalysisResult {
  impact: string;
  exploitationPath: string;
  remediation: string;
}

export interface FindingRankItem {
  findingId: string;
  rank: number;
  priority: "critical" | "high" | "medium" | "low";
  reasoning: string;
}

export interface GhostTriageResult {
  triageSummary: string;
  rankings: FindingRankItem[];
  deobfuscationNotes?: string;
}

export interface DeobfuscateResult {
  deobfuscated: string;
  explanation: string;
}

export interface AIProviderAdapter {
  readonly provider: AIProvider;
  testConnection(config: AIConfig): Promise<{ success: boolean; message: string; model?: string }>;
  analyzeFinding(config: AIConfig, finding: FindingInput): Promise<FindingAnalysisResult>;
  runGhostTriage(config: AIConfig, scan: ScanTriageInput): Promise<GhostTriageResult>;
  deobfuscateCode(config: AIConfig, code: string): Promise<DeobfuscateResult>;
}

export interface ScanTriageInput {
  scanId: string;
  targetValue: string;
  findings: FindingInput[];
}

export const DEFAULT_AI_MODELS: Record<AIProvider, string> = {
  ollama: "llama3",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-sonnet-20241022",
  gemini: "gemini-1.5-flash",
  grok: "grok-beta",
  openrouter: "openai/gpt-4o-mini",
};

export const DEFAULT_AI_ENDPOINTS: Record<AIProvider, string> = {
  ollama: "http://localhost:11434",
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  grok: "https://api.x.ai/v1",
  openrouter: "https://openrouter.ai/api/v1",
};
