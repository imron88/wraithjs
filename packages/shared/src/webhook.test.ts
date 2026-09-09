import test from "node:test";
import assert from "node:assert/strict";
import {
  signWebhookPayload,
  verifyWebhookSignature,
  buildWebhookPayload,
  buildSlackFindingAlert,
} from "./webhook.js";

const testSecret = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const testPayload = JSON.stringify({
  event: "scan.completed",
  data: { scanId: "scan-123", findingsCount: 2 },
});

test("webhook: should generate valid signature with sha256= prefix", () => {
  const sig = signWebhookPayload(testPayload, testSecret);
  assert.match(sig, /^sha256=[0-9a-f]{64}$/);
});

test("webhook: should verify correct signature with sha256= prefix", () => {
  const sig = signWebhookPayload(testPayload, testSecret);
  const isValid = verifyWebhookSignature(testPayload, sig, testSecret);
  assert.equal(isValid, true);
});

test("webhook: should verify correct signature without sha256= prefix (raw hex)", () => {
  const sig = signWebhookPayload(testPayload, testSecret);
  const rawHex = sig.replace("sha256=", "");
  const isValid = verifyWebhookSignature(testPayload, rawHex, testSecret);
  assert.equal(isValid, true);
});

test("webhook: should reject tampered payload", () => {
  const sig = signWebhookPayload(testPayload, testSecret);
  const tampered = testPayload.replace("scan-123", "scan-999");
  const isValid = verifyWebhookSignature(tampered, sig, testSecret);
  assert.equal(isValid, false);
});

test("webhook: should reject wrong secret", () => {
  const sig = signWebhookPayload(testPayload, testSecret);
  const wrongSecret = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
  const isValid = verifyWebhookSignature(testPayload, sig, wrongSecret);
  assert.equal(isValid, false);
});

test("webhook: should reject malformed or empty signature header", () => {
  assert.equal(verifyWebhookSignature(testPayload, "", testSecret), false);
  assert.equal(verifyWebhookSignature(testPayload, null, testSecret), false);
  assert.equal(verifyWebhookSignature(testPayload, "invalid-sig", testSecret), false);
  assert.equal(verifyWebhookSignature(testPayload, "sha256=short", testSecret), false);
});

test("webhook: enforces Rule #4: findings in payload are strictly redacted", () => {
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
  assert.ok(jsonStr.includes("AKIA****************1234"));
  assert.ok(!jsonStr.includes("raw_secret_here_must_not_leak"));
  assert.equal(payload.data.findings?.[0]?.redactedValue, "AKIA****************1234");
});

test("webhook: builds Slack alert with masked finding snippets and Block Kit structure", () => {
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

  assert.ok(slackPayload.text.includes("1 New Finding(s)"));
  assert.ok(slackPayload.blocks.length > 2);
  const jsonStr = JSON.stringify(slackPayload);
  assert.ok(jsonStr.includes("sk_live_****************abcd"));
});
