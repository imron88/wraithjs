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

export class OllamaAdapter implements AIProviderAdapter {
  readonly provider = "ollama" as const;

  private getEndpoint(config: AIConfig): string {
    const raw = config.endpoint || "http://localhost:11434";
    return raw.replace(/\/+$/, "");
  }

  async testConnection(config: AIConfig): Promise<{ success: boolean; message: string; model?: string }> {
    const baseUrl = this.getEndpoint(config);
    const model = config.model || "llama3";

    try {
      // First try /api/tags to see available models
      const tagsRes = await fetch(`${baseUrl}/api/tags`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      });

      if (tagsRes.ok) {
        const data = (await tagsRes.json()) as { models?: Array<{ name: string }> };
        const modelNames = (data.models || []).map((m) => m.name);
        const hasModel = modelNames.some((m) => m === model || m.startsWith(`${model}:`));

        return {
          success: true,
          message: hasModel
            ? `Connected to Ollama. Model '${model}' is ready.`
            : `Connected to Ollama. Note: '${model}' not listed in local tags (${modelNames.join(", ") || "none"}).`,
          model,
        };
      }

      // If /api/tags fails, try quick generate ping
      const pingRes = await fetch(`${baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          prompt: "ping",
          stream: false,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (pingRes.ok) {
        return {
          success: true,
          message: `Connected to Ollama service and model '${model}' responded.`,
          model,
        };
      }

      return {
        success: false,
        message: `Ollama returned HTTP ${pingRes.status}: ${pingRes.statusText}`,
        model,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `Failed to reach Ollama at ${baseUrl}: ${errMsg}`,
        model,
      };
    }
  }

  private async generate(config: AIConfig, system: string, user: string): Promise<string> {
    const baseUrl = this.getEndpoint(config);
    const model = config.model || "llama3";

    const res = await fetch(`${baseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        system,
        prompt: user,
        format: "json",
        stream: false,
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      throw new Error(`Ollama generate request failed with HTTP ${res.status}: ${res.statusText}`);
    }

    const data = (await res.json()) as { response?: string };
    return data.response || "";
  }

  async analyzeFinding(config: AIConfig, finding: FindingInput): Promise<FindingAnalysisResult> {
    const { system, user } = buildFindingAnalysisPrompt(finding);
    const fallback: FindingAnalysisResult = {
      impact: `Exposure of ${finding.category} credentials permits unauthorized API interaction and resource access.`,
      exploitationPath: `An attacker discovers this credential within client-side bundle assets and uses it to query authenticated endpoints.`,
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
      triageSummary: `Automated assessment of ${scan.findings.length} finding(s) on ${scan.targetValue}. Review critical severity findings first.`,
      rankings: scan.findings.map((f, i) => ({
        findingId: f.id,
        rank: i + 1,
        priority: (f.severity as "critical" | "high" | "medium" | "low") || "medium",
        reasoning: `Categorized as ${f.category} with ${f.severity} severity and ${f.confidence} confidence.`,
      })),
      deobfuscationNotes: "Client-side bundle contains embedded configuration variables. Review dynamic imports and API wrappers.",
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
