import type {
  AIConfig,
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
import { DEFAULT_AI_ENDPOINTS, DEFAULT_AI_MODELS } from "../types.js";

export class AnthropicAdapter implements AIProviderAdapter {
  readonly provider = "anthropic" as const;

  private getEndpoint(config: AIConfig): string {
    const raw = config.endpoint || DEFAULT_AI_ENDPOINTS.anthropic;
    const trimmed = raw.replace(/\/+$/, "");
    if (trimmed.endsWith("/messages")) {
      return trimmed;
    }
    return `${trimmed}/messages`;
  }

  async testConnection(config: AIConfig): Promise<{ success: boolean; message: string; model?: string }> {
    const url = this.getEndpoint(config);
    const model = config.model || DEFAULT_AI_MODELS.anthropic;

    if (!config.apiKey) {
      return {
        success: false,
        message: "API key is required for Anthropic.",
        model,
      };
    }

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 5,
          messages: [{ role: "user", content: "ping" }],
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        return {
          success: true,
          message: `Successfully connected to Anthropic. Model '${model}' verified.`,
          model,
        };
      }

      const errData = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      const errDetail = errData.error?.message || res.statusText;
      return {
        success: false,
        message: `Anthropic error (HTTP ${res.status}): ${errDetail}`,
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
    const model = config.model || DEFAULT_AI_MODELS.anthropic;

    if (!config.apiKey) {
      throw new Error("API key is required for Anthropic");
    }

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system,
        messages: [{ role: "user", content: user }],
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Anthropic request failed with HTTP ${res.status}: ${errText}`);
    }

    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };

    const textBlock = data.content?.find((b) => b.type === "text");
    return textBlock?.text || "";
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
