import crypto from "node:crypto";

export interface WebhookFindingSummary {
  id: string;
  category: string;
  severity: string;
  confidence: string;
  redactedValue: string;
  fileLine?: string | null;
}

export interface WebhookPayloadData {
  scanId: string;
  target: string;
  mode: string;
  status: string;
  startedAt: string;
  finishedAt?: string | null;
  findingsCount: number;
  wafFingerprint?: string | null;
  findings?: WebhookFindingSummary[];
  error?: string | null;
}

export interface WebhookPayload {
  id: string;
  event: "scan.completed" | "scan.failed" | "ping";
  timestamp: string;
  data: WebhookPayloadData;
}

export interface SlackBlock {
  type: string;
  text?: {
    type: string;
    text: string;
    emoji?: boolean;
  };
  fields?: Array<{
    type: string;
    text: string;
  }>;
}

export interface SlackMessagePayload {
  text: string;
  blocks: SlackBlock[];
}

/**
 * Sign a webhook payload using HMAC-SHA256.
 * Outputs standard `sha256=<hex>` format.
 */
export function signWebhookPayload(payloadStr: string, secretHex: string): string {
  const hmac = crypto.createHmac("sha256", secretHex);
  hmac.update(payloadStr, "utf8");
  const digest = hmac.digest("hex");
  return `sha256=${digest}`;
}

/**
 * Verify a webhook signature using constant-time comparison (Rule #10).
 */
export function verifyWebhookSignature(
  payloadStr: string,
  signatureHeader: string | null | undefined,
  secretHex: string
): boolean {
  if (!signatureHeader || !secretHex) {
    return false;
  }

  // Support both "sha256=<hex>" and raw hex
  const providedHex = signatureHeader.startsWith("sha256=")
    ? signatureHeader.slice(7).trim()
    : signatureHeader.trim();

  if (providedHex.length !== 64) {
    return false;
  }

  const hmac = crypto.createHmac("sha256", secretHex);
  hmac.update(payloadStr, "utf8");
  const expectedHex = hmac.digest("hex");

  try {
    const providedBuf = Buffer.from(providedHex, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");

    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  } catch {
    return false;
  }
}

/**
 * Build a standard WraithJS webhook event payload.
 * Strictly enforces Rule #4: All findings contain ONLY redacted values.
 */
export function buildWebhookPayload(
  event: "scan.completed" | "scan.failed" | "ping",
  scan: {
    id: string;
    target?: { value: string } | null;
    mode?: string | null;
    status: string;
    startedAt?: Date | string | null;
    finishedAt?: Date | string | null;
    findingsCount?: number;
    wafFingerprint?: string | null;
    error?: string | null;
  },
  findings: Array<{
    id: string;
    category: string;
    severity: string;
    confidence: string;
    redactedValue: string;
    fileLine?: string | null;
  }> = []
): WebhookPayload {
  const targetStr = scan.target?.value || "unknown";

  const sanitizedFindings: WebhookFindingSummary[] = findings.map((f) => ({
    id: f.id,
    category: f.category,
    severity: f.severity,
    confidence: f.confidence,
    redactedValue: f.redactedValue, // Rule #4: Redacted by default
    fileLine: f.fileLine || null,
  }));

  return {
    id: crypto.randomUUID(),
    event,
    timestamp: new Date().toISOString(),
    data: {
      scanId: scan.id,
      target: targetStr,
      mode: scan.mode || "domain",
      status: scan.status,
      startedAt: scan.startedAt
        ? new Date(scan.startedAt).toISOString()
        : new Date().toISOString(),
      finishedAt: scan.finishedAt
        ? new Date(scan.finishedAt).toISOString()
        : null,
      findingsCount: scan.findingsCount ?? sanitizedFindings.length,
      wafFingerprint: scan.wafFingerprint || null,
      findings: sanitizedFindings,
      error: scan.error || null,
    },
  };
}

/**
 * Build a Slack Block Kit alert payload for new findings detected on monitored targets.
 * Strictly enforces Rule #4: Secrets are redacted.
 */
export function buildSlackFindingAlert(
  target: string,
  scanId: string,
  delta: { newCount: number; resolvedCount: number; unchangedCount?: number },
  newFindings: Array<{
    id: string;
    category: string;
    severity: string;
    redactedValue: string;
    fileLine?: string | null;
  }> = [],
  dashboardUrl = "http://localhost:3000"
): SlackMessagePayload {
  const headerText = `🚨 WraithJS Alert: ${delta.newCount} New Finding(s) Detected`;

  const blocks: SlackBlock[] = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: headerText,
        emoji: true,
      },
    },
    {
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*Target:*\n\`${target}\``,
        },
        {
          type: "mrkdwn",
          text: `*Scan ID:*\n\`${scanId}\``,
        },
        {
          type: "mrkdwn",
          text: `*Attack Surface Delta:*\n+${delta.newCount} New | -${delta.resolvedCount} Resolved`,
        },
        {
          type: "mrkdwn",
          text: `*Timestamp:*\n${new Date().toUTCString()}`,
        },
      ],
    },
  ];

  // Add finding items (up to top 5)
  if (newFindings.length > 0) {
    const sample = newFindings.slice(0, 5);
    const findingItems = sample
      .map((f, idx) => {
        const line = f.fileLine ? ` at \`${f.fileLine}\`` : "";
        return `${idx + 1}. *[${f.severity.toUpperCase()}]* ${f.category}${line}\n   Value: \`${f.redactedValue}\``;
      })
      .join("\n\n");

    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Top New Findings (Redacted):*\n${findingItems}`,
      },
    });

    if (newFindings.length > 5) {
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `_...and ${newFindings.length - 5} more finding(s) in dashboard._`,
        },
      });
    }
  }

  // Link to dashboard
  blocks.push({
    type: "section",
    text: {
      type: "mrkdwn",
      text: `<${dashboardUrl}/scans/${scanId}|View Full Scan in WraithJS Dashboard>`,
    },
  });

  return {
    text: headerText,
    blocks,
  };
}

export interface WebhookDeliveryResult {
  success: boolean;
  statusCode?: number;
  durationMs: number;
  attempts: number;
  error?: string;
}

/**
 * Execute delivery of a webhook payload with exponential backoff retries.
 */
export async function executeWebhookDelivery(
  url: string,
  secretHex: string,
  event: string,
  payload: WebhookPayload,
  maxAttempts = 3
): Promise<WebhookDeliveryResult> {
  const payloadStr = JSON.stringify(payload);
  const signature = signWebhookPayload(payloadStr, secretHex);

  let success = false;
  let lastStatusCode: number | undefined;
  let lastError: string | undefined;
  let totalDuration = 0;
  let attempt = 0;

  while (attempt < maxAttempts && !success) {
    attempt++;
    const startTime = Date.now();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-WraithJS-Signature": signature,
          "X-WraithJS-Event": event,
          "X-WraithJS-Delivery": payload.id,
          "User-Agent": "WraithJS-Webhook/2.0.0",
        },
        body: payloadStr,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const duration = Date.now() - startTime;
      totalDuration += duration;
      lastStatusCode = res.status;

      if (res.ok) {
        success = true;
      } else {
        lastError = `HTTP ${res.status}: ${res.statusText || "Server error"}`;
      }
    } catch (err: any) {
      const duration = Date.now() - startTime;
      totalDuration += duration;
      lastError = err.name === "AbortError" ? "Request timed out (10s)" : err.message;
    }

    if (!success && attempt < maxAttempts) {
      const backoffMs = attempt * 500 * (attempt === 2 ? 2 : 1);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }

  return {
    success,
    statusCode: lastStatusCode,
    durationMs: totalDuration,
    attempts: attempt,
    error: success ? undefined : lastError,
  };
}
