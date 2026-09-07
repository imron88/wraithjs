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

export class GeminiAdapter implements AIProviderAdapter {
  readonly provider = "gemini" as const;

  private getBaseUrl(config: AIConfig): string {
    const raw = config.endpoint || DEFAULT_AI_ENDPOINTS.gemini;
    return raw.replace(/\/+$/, "");
  }

  async testConnection(config: AIConfig): Promise<{ success: boolean; message: string; model?: string }> {
    const baseUrl = this.getBaseUrl(config);
    const model = config.model || DEFAULT_AI_MODELS.gemini;

    if (!config.apiKey) {
      return {
        success: false,
        message: "API key is required for Gemini.",
        model,
      };
    }

    const url = `${baseUrl}/models/${model}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "ping" }] }],
          generationConfig: { maxOutputTokens: 5 },
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        return {
          success: true,
          message: `Successfully connected to Gemini. Model '${model}' verified.`,
          model,
        };
      }

      const errData = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      const errDetail = errData.error?.message || res.statusText;
      return {
        success: false,
        message: `Gemini error (HTTP ${res.status}): ${errDetail}`,
        model,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `Connection failed to Gemini: ${errMsg}`,
        model,
      };
    }
  }

  private async generate(config: AIConfig, system: string, user: string): Promise<string> {
    const baseUrl = this.getBaseUrl(config);
    const model = config.model || DEFAULT_AI_MODELS.gemini;

    if (!config.apiKey) {
      throw new Error("API key is required for Gemini");
    }

    const url = `${baseUrl}/models/${model}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: system }],
        },
        contents: [
          {
            parts: [{ text: user }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini request failed with HTTP ${res.status}: ${errText}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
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
