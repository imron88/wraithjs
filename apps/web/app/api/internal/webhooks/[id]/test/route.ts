import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import {
  decryptData,
  buildWebhookPayload,
  executeWebhookDelivery,
} from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/internal/webhooks/[id]/test — Send an immediate test ping event.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const webhook = await prisma.webhook.findUnique({
      where: { id },
    });

    if (!webhook) {
      return NextResponse.json(
        { success: false, error: "Webhook not found" },
        { status: 404 }
      );
    }

    let secret: string;
    try {
      secret = decryptData(webhook.encryptedSecret);
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: `Failed to decrypt secret: ${err.message}` },
        { status: 500 }
      );
    }

    const testPayload = buildWebhookPayload(
      "ping",
      {
        id: "test-ping-scan",
        status: "completed",
        target: { value: "https://wraithjs.local" },
        startedAt: new Date(),
        finishedAt: new Date(),
        findingsCount: 1,
      },
      [
        {
          id: "test-finding",
          category: "Test Secret",
          severity: "info",
          confidence: "high",
          redactedValue: "TEST****************1234",
          fileLine: "test.js:1",
        },
      ]
    );

    const result = await executeWebhookDelivery(
      webhook.url,
      secret,
      "ping",
      testPayload,
      1 // Single attempt for manual test
    );

    // Persist delivery log
    await prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        event: "ping",
        statusCode: result.statusCode || 0,
        durationMs: result.durationMs,
        success: result.success,
        attempts: result.attempts,
        error: result.error || null,
        requestPayload: JSON.stringify({
          scanId: "test-ping-scan",
          event: "ping",
          findingsCount: 1,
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

    if (result.success) {
      return NextResponse.json({
        success: true,
        message: `Test ping delivered successfully (HTTP ${result.statusCode})`,
        data: result,
      });
    } else {
      return NextResponse.json(
        {
          success: false,
          error: result.error || `HTTP error ${result.statusCode}`,
          data: result,
        },
        { status: 400 }
      );
    }
  } catch (err: any) {
    console.error("[WebhooksAPI] Error sending test webhook:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
