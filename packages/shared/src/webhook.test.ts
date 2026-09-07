import { describe, it, expect } from "vitest";
import {
  signWebhookPayload,
  verifyWebhookSignature,
  buildWebhookPayload,
  buildSlackFindingAlert,
} from "./webhook.js";

describe("webhook signing & verification (Rule #10)", () => {
  const testSecret = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const testPayload = JSON.stringify({
    event: "scan.completed",
    data: { scanId: "scan-123", findingsCount: 2 },
  });

  it("should generate valid signature with sha256= prefix", () => {
    const sig = signWebhookPayload(testPayload, testSecret);
    expect(sig).toMatch(/^sha256=[0-9a-f]{64}$/);
  });

  it("should verify correct signature with sha256= prefix", () => {
    const sig = signWebhookPayload(testPayload, testSecret);
    const isValid = verifyWebhookSignature(testPayload, sig, testSecret);
    expect(isValid).toBe(true);
  });

  it("should verify correct signature without sha256= prefix (raw hex)", () => {
    const sig = signWebhookPayload(testPayload, testSecret);
    const rawHex = sig.replace("sha256=", "");
    const isValid = verifyWebhookSignature(testPayload, rawHex, testSecret);
    expect(isValid).toBe(true);
  });

  it("should reject tampered payload", () => {
    const sig = signWebhookPayload(testPayload, testSecret);
    const tampered = testPayload.replace("scan-123", "scan-999");
    const isValid = verifyWebhookSignature(tampered, sig, testSecret);
    expect(isValid).toBe(false);
  });

  it("should reject wrong secret", () => {
    const sig = signWebhookPayload(testPayload, testSecret);
    const wrongSecret = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
    const isValid = verifyWebhookSignature(testPayload, sig, wrongSecret);
    expect(isValid).toBe(false);
  });

  it("should reject malformed or empty signature header", () => {
    expect(verifyWebhookSignature(testPayload, "", testSecret)).toBe(false);
    expect(verifyWebhookSignature(testPayload, null, testSecret)).toBe(false);
    expect(verifyWebhookSignature(testPayload, "invalid-sig", testSecret)).toBe(false);
    expect(verifyWebhookSignature(testPayload, "sha256=short", testSecret)).toBe(false);
  });

  it("enforces Rule #4: findings in payload are strictly redacted", () => {
    const mockFindings = [
      {
        id: "find-1",
        category: "AWS Access Key",
        severity: "critical",
        confidence: "high",
        redactedValue: "AKIA****************1234",
        encryptedValue: "raw_secret_here_must_not_leak",
        fileLine: "bundle.js:100",
      },
    ];

    const payload = buildWebhookPayload(
      "scan.completed",
      {
        id: "scan-1",
        status: "completed",
        target: { value: "https://example.com" },
      },
      mockFindings
    );

    const jsonStr = JSON.stringify(payload);
    expect(jsonStr).toContain("AKIA****************1234");
    expect(jsonStr).not.toContain("raw_secret_here_must_not_leak");
    expect(payload.data.findings![0].redactedValue).toBe("AKIA****************1234");
  });

  it("builds Slack alert with masked finding snippets and Block Kit structure", () => {
    const slackPayload = buildSlackFindingAlert(
      "https://example.com",
      "scan-abc",
      { newCount: 1, resolvedCount: 0 },
      [
        {
          id: "find-1",
          category: "Stripe Secret Key",
          severity: "critical",
          redactedValue: "sk_live_****************abcd",
          fileLine: "app.js:45",
        },
      ]
    );

    expect(slackPayload.text).toContain("1 New Finding(s)");
    expect(slackPayload.blocks.length).toBeGreaterThan(2);
    const jsonStr = JSON.stringify(slackPayload);
    expect(jsonStr).toContain("sk_live_****************abcd");
  });
});
