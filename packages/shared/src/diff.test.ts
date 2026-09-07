import test from "node:test";
import assert from "node:assert/strict";
import { computeFindingFingerprint, computeScanDiff, FindingDiffItem } from "./diff.js";

test("diff: computeFindingFingerprint generates consistent fingerprints", () => {
  const fp1 = computeFindingFingerprint({
    category: "Payment SaaS",
    fileLine: "src/billing.ts:10",
    redactedValue: "sk_live_********8877",
  });

  const fp2 = computeFindingFingerprint({
    category: "Payment SaaS",
    location: "src/billing.ts:10",
    redactedValue: "sk_live_********8877",
  });

  assert.equal(fp1, fp2);
  assert.equal(fp1, "payment saas::src/billing.ts:10::sk_live_********8877");
});

test("diff: computeScanDiff accurately detects new, resolved, and unchanged findings", () => {
  const previousFindings: FindingDiffItem[] = [
    {
      id: "f1",
      category: "Payment SaaS",
      fileLine: "src/billing.ts:10",
      redactedValue: "sk_live_********8877",
      severity: "critical",
    },
    {
      id: "f2",
      category: "Cloud Keys",
      fileLine: "src/auth.ts:25",
      redactedValue: "AKIA********MPLE",
      severity: "high",
    },
    {
      id: "f3",
      category: "Google API",
      fileLine: "app.bundle.js:4",
      redactedValue: "AIza********rstu",
      severity: "medium",
    },
  ];

  const currentFindings: FindingDiffItem[] = [
    // Unchanged: f1
    {
      id: "f4",
      category: "Payment SaaS",
      fileLine: "src/billing.ts:10",
      redactedValue: "sk_live_********8877",
      severity: "critical",
    },
    // Unchanged: f2
    {
      id: "f5",
      category: "Cloud Keys",
      fileLine: "src/auth.ts:25",
      redactedValue: "AKIA********MPLE",
      severity: "high",
    },
    // New: f6 (GitHub Personal Access Token)
    {
      id: "f6",
      category: "Developer Token",
      fileLine: "src/deploy.ts:40",
      redactedValue: "ghp_********9999",
      severity: "critical",
    },
    // Notice: f3 (Google API) was removed in currentFindings -> resolved!
  ];

  const diff = computeScanDiff(currentFindings, previousFindings);

  assert.equal(diff.delta.newCount, 1, "Expected 1 new finding");
  assert.equal(diff.delta.resolvedCount, 1, "Expected 1 resolved finding");
  assert.equal(diff.delta.unchangedCount, 2, "Expected 2 unchanged findings");
  assert.equal(diff.delta.totalCurrent, 3);
  assert.equal(diff.delta.totalPrevious, 3);

  assert.equal(diff.newFindings.length, 1);
  assert.equal(diff.newFindings[0]?.id, "f6");
  assert.equal(diff.newFindings[0]?.category, "Developer Token");

  assert.equal(diff.resolvedFindings.length, 1);
  assert.equal(diff.resolvedFindings[0]?.id, "f3");
  assert.equal(diff.resolvedFindings[0]?.category, "Google API");

  assert.equal(diff.unchangedFindings.length, 2);
  assert.equal(diff.unchangedFindings.map((f) => f.id).sort().join(","), "f4,f5");
});

test("diff: computeScanDiff handles initial baseline (empty previous findings)", () => {
  const currentFindings: FindingDiffItem[] = [
    {
      id: "f1",
      category: "Hidden Endpoint",
      fileLine: "app.bundle.js:12",
      redactedValue: "/internal/v2/admin",
      severity: "info",
    },
  ];

  const diff = computeScanDiff(currentFindings, []);

  assert.equal(diff.delta.newCount, 1);
  assert.equal(diff.delta.resolvedCount, 0);
  assert.equal(diff.delta.unchangedCount, 0);
  assert.equal(diff.newFindings.length, 1);
});
