import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFindingAnalysisPrompt,
  buildGhostTriagePrompt,
  buildDeobfuscationPrompt,
  extractJsonFromText,
  getAIAdapter,
  getSupportedAIProviders,
  DEFAULT_AI_MODELS,
  DEFAULT_AI_ENDPOINTS,
} from "./index.js";

describe("ai: prompts and json extraction", () => {
  it("builds finding analysis prompt without leaking raw secrets", () => {
    const { system, user } = buildFindingAnalysisPrompt({
      id: "find-1",
      category: "Stripe Secret Key",
      severity: "critical",
      confidence: "high",
      redactedValue: "sk_l********************************8877",
      fileLine: "src/billing.ts:12",
      rawSnippet: "const key = 'sk_l********************************8877';",
    });

    assert.ok(system.includes("WraithJS Security Intelligence"));
    assert.ok(user.includes("Stripe Secret Key"));
    assert.ok(user.includes("sk_l********************************8877"));
    assert.ok(user.includes("src/billing.ts:12"));
  });

  it("builds ghost triage prompt with findings list", () => {
    const { system, user } = buildGhostTriagePrompt({
      scanId: "scan-123",
      targetValue: "target.local",
      findings: [
        {
          id: "f1",
          category: "AWS Key",
          severity: "critical",
          confidence: "high",
          redactedValue: "AKIA************1234",
          fileLine: "app.js:10",
        },
      ],
    });

    assert.ok(system.includes("Ghost AI Mode"));
    assert.ok(user.includes("target.local"));
    assert.ok(user.includes("AKIA************1234"));
  });

  it("builds deobfuscation prompt", () => {
    const { system, user } = buildDeobfuscationPrompt("function a(b,c){return b+c}");
    assert.ok(system.includes("Reverse Engineering Intelligence"));
    assert.ok(user.includes("function a(b,c){return b+c}"));
  });

  it("extracts json from markdown fences and raw text", () => {
    const jsonStr = JSON.stringify({ impact: "Severe", exploitationPath: "Direct access", remediation: "Rotate key" });
    const markdown = `Here is the analysis:\n\`\`\`json\n${jsonStr}\n\`\`\`\nHope this helps.`;

    const extracted = extractJsonFromText(markdown, { impact: "", exploitationPath: "", remediation: "" });
    assert.equal(extracted.impact, "Severe");
    assert.equal(extracted.exploitationPath, "Direct access");
    assert.equal(extracted.remediation, "Rotate key");
  });

  it("provides adapter for all 6 supported providers", () => {
    const providers = getSupportedAIProviders();
    assert.equal(providers.length, 6);
    assert.deepEqual(providers, ["ollama", "openai", "anthropic", "gemini", "grok", "openrouter"]);

    for (const p of providers) {
      const adapter = getAIAdapter(p);
      assert.equal(adapter.provider, p);
      assert.ok(DEFAULT_AI_MODELS[p]);
      assert.ok(DEFAULT_AI_ENDPOINTS[p]);
    }
  });
});
