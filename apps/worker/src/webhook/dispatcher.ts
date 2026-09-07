import { prisma } from "@wraithjs/db";
import {
  decryptData,
  buildWebhookPayload,
  buildSlackFindingAlert,
  executeWebhookDelivery,
  WebhookPayload,
} from "@wraithjs/shared";

/**
 * Deliver a webhook event with exponential backoff retries and audit logging.
 */
export async function deliverWebhookWithRetry(
  webhook: { id: string; url: string; encryptedSecret: string },
  event: "scan.completed" | "scan.failed" | "ping",
  payload: WebhookPayload,
  maxAttempts = 3
): Promise<{ success: boolean; statusCode?: number; attempts: number; error?: string }> {
  let secret: string;
  try {
    secret = decryptData(webhook.encryptedSecret);
  } catch (err: any) {
    const errorMsg = `Failed to decrypt webhook secret: ${err.message}`;
    console.error(`[Webhook ${webhook.id}] ${errorMsg}`);
    await prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        event,
        statusCode: 0,
        durationMs: 0,
        success: false,
        attempts: 1,
        error: errorMsg,
      },
    });
    return { success: false, attempts: 1, error: errorMsg };
  }

  const result = await executeWebhookDelivery(
    webhook.url,
    secret,
    event,
    payload,
    maxAttempts
  );

  // Persist delivery record
  try {
    await prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        event,
        statusCode: result.statusCode || 0,
        durationMs: result.durationMs,
        success: result.success,
        attempts: result.attempts,
        error: result.error || null,
        requestPayload: JSON.stringify({
          scanId: payload.data.scanId,
          event: payload.event,
          findingsCount: payload.data.findingsCount,
        }),
      },
    });

    await prisma.webhook.update({
      where: { id: webhook.id },
      data: {
        lastDeliveryStatus: result.success ? "success" : "failed",
        lastDeliveredAt: new Date(),
      },
    });
  } catch (dbErr) {
    console.error(`[Webhook ${webhook.id}] Failed to persist delivery log:`, dbErr);
  }

  return {
    success: result.success,
    statusCode: result.statusCode,
    attempts: result.attempts,
    error: result.error,
  };
}

/**
 * Dispatch webhooks for a given scan event (e.g. scan.completed, scan.failed).
 */
export async function dispatchWebhooksForEvent(
  event: "scan.completed" | "scan.failed",
  scan: any,
  findings: any[] = []
): Promise<void> {
  try {
    const webhooks = await prisma.webhook.findMany({
      where: { isActive: true },
    });

    const matchingWebhooks = webhooks.filter((wh) => {
      const subscribedEvents = wh.events.split(",").map((e) => e.trim());
      return subscribedEvents.includes(event) || subscribedEvents.includes("*");
    });

    if (matchingWebhooks.length === 0) {
      return;
    }

    console.log(
      `[WebhookDispatcher] Dispatching ${event} for scan ${scan.id} to ${matchingWebhooks.length} webhook(s)`
    );

    const payload = buildWebhookPayload(event, scan, findings);

    // Dispatch concurrently without blocking the scan pipeline
    await Promise.allSettled(
      matchingWebhooks.map((wh) => deliverWebhookWithRetry(wh, event, payload))
    );
  } catch (err) {
    console.error("[WebhookDispatcher] Error in dispatchWebhooksForEvent:", err);
  }
}

/**
 * Dispatch an alert to Slack Incoming Webhook if enabled and new findings detected.
 */
export async function dispatchSlackAlert(
  target: string,
  scanId: string,
  delta: { newCount: number; resolvedCount: number; unchangedCount?: number },
  newFindings: any[] = []
): Promise<boolean> {
  try {
    const setting = await prisma.setting.findUnique({
      where: { key: "slack_config" },
    });

    if (!setting) return false;

    let config: {
      enabled: boolean;
      webhookUrl?: string;
      notifyOnNewFindingsOnly?: boolean;
    };

    if (setting.encryptedValue) {
      const decrypted = decryptData(setting.encryptedValue);
      config = JSON.parse(decrypted);
    } else if (setting.value) {
      config = JSON.parse(setting.value);
    } else {
      return false;
    }

    if (!config.enabled || !config.webhookUrl) {
      return false;
    }

    if (config.notifyOnNewFindingsOnly && delta.newCount <= 0) {
      return false;
    }

    console.log(
      `[SlackAlert] Sending alert for target ${target} (${delta.newCount} new finding(s)) to Slack...`
    );

    const payload = buildSlackFindingAlert(target, scanId, delta, newFindings);

    const res = await fetch(config.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.warn(`[SlackAlert] Slack returned status ${res.status}: ${res.statusText}`);
      return false;
    }

    console.log(`[SlackAlert] Successfully posted alert to Slack for scan ${scanId}`);
    return true;
  } catch (err: any) {
    console.error("[SlackAlert] Failed to dispatch Slack alert:", err?.message || err);
    return false;
  }
}
