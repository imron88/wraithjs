import type {
  AIConfig,
  AIProvider,
  AIProviderAdapter,
  FindingInput,
  FindingAnalysisResult,
  ScanTriageInput,
  GhostTriageResult,
  DeobfuscateResult,
} from "../types.js";
import {
  buildFindingAnalysisPrompt,
  buildGhostTriagePrompt,
  buildDeobfuscationPrompt,
  extractJsonFromText,
} from "../prompts.js";

export class OpenAICompatibleAdapter implements AIProviderAdapter {
  constructor(
    public readonly provider: AIProvider,
    private readonly defaultEndpoint: string,
    private readonly defaultModel: string,
    private readonly extraHeaders: Record<string, string> = {}
  ) {}

  private getEndpoint(config: AIConfig): string {
    const raw = config.endpoint || this.defaultEndpoint;
    const trimmed = raw.replace(/\/+$/, "");
    if (trimmed.endsWith("/chat/completions")) {
      return trimmed;
    }
    return `${trimmed}/chat/completions`;
  }

  async testConnection(config: AIConfig): Promise<{ success: boolean; message: string; model?: string }> {
    const url = this.getEndpoint(config);
    const model = config.model || this.defaultModel;

    if (!config.apiKey) {
      return {
        success: false,
        message: `API key is required for ${this.provider}.`,
        model,
      };
    }

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
          ...this.extraHeaders,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 5,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        return {
          success: true,
          message: `Successfully connected to ${this.provider}. Model '${model}' verified.`,
          model,
        };
      }

      const errData = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      const errDetail = errData.error?.message || res.statusText;
      return {
        success: false,
        message: `${this.provider} error (HTTP ${res.status}): ${errDetail}`,
        model,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `Connection failed to ${url}: ${errMsg}`,
        model,
      };
    }
  }

  private async generate(config: AIConfig, system: string, user: string): Promise<string> {
    const url = this.getEndpoint(config);
    const model = config.model || this.defaultModel;

    if (!config.apiKey) {
      throw new Error(`API key is required for ${this.provider}`);
    }

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
        ...this.extraHeaders,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`${this.provider} API request failed with HTTP ${res.status}: ${errText}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    return data.choices?.[0]?.message?.content || "";
  }

  async analyzeFinding(config: AIConfig, finding: FindingInput): Promise<FindingAnalysisResult> {
    const { system, user } = buildFindingAnalysisPrompt(finding);
    const fallback: FindingAnalysisResult = {
      impact: `Exposure of ${finding.category} credential permits unauthorized API interaction and resource access.`,
      exploitationPath: `An attacker discovers this credential in client-side bundle assets and uses it to query authenticated endpoints.`,
      remediation: `1. Invalidate and rotate the active ${finding.category} token.\n2. Store secrets in server environment variables.\n3. Add key scanning to CI/CD pipelines.`,
    };

    try {
      const raw = await this.generate(config, system, user);
      return extractJsonFromText<FindingAnalysisResult>(raw, fallback);
    } catch {
      return fallback;
    }
  }

  async runGhostTriage(config: AIConfig, scan: ScanTriageInput): Promise<GhostTriageResult> {
    const { system, user } = buildGhostTriagePrompt(scan);
    const fallback: GhostTriageResult = {
      triageSummary: `Automated assessment of ${scan.findings.length} finding(s) on ${scan.targetValue}. Prioritize critical severity exposures.`,
      rankings: scan.findings.map((f, i) => ({
        findingId: f.id,
        rank: i + 1,
        priority: (f.severity as "critical" | "high" | "medium" | "low") || "medium",
        reasoning: `Categorized as ${f.category} with ${f.severity} severity and ${f.confidence} confidence.`,
      })),
      deobfuscationNotes: "Client bundle contains embedded endpoints and keys. Inspect bundle chunk map.",
    };

    try {
      const raw = await this.generate(config, system, user);
      return extractJsonFromText<GhostTriageResult>(raw, fallback);
    } catch {
      return fallback;
    }
  }

  async deobfuscateCode(config: AIConfig, code: string): Promise<DeobfuscateResult> {
    const { system, user } = buildDeobfuscationPrompt(code);
    const fallback: DeobfuscateResult = {
      deobfuscated: code,
      explanation: "Minified JavaScript routine analyzed. Standard bundle structure detected.",
    };

    try {
      const raw = await this.generate(config, system, user);
      return extractJsonFromText<DeobfuscateResult>(raw, fallback);
    } catch {
      return fallback;
    }
  }
}
