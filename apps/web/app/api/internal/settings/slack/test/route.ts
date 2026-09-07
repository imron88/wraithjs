import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { decryptData, buildSlackFindingAlert } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/internal/settings/slack/test — Send a test alert to Slack Incoming Webhook.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    let targetUrl = body.webhookUrl;

    if (!targetUrl || targetUrl.includes("••••")) {
      const setting = await prisma.setting.findUnique({
        where: { key: "slack_config" },
      });

      if (setting?.encryptedValue) {
        try {
          const dec = decryptData(setting.encryptedValue);
          const p = JSON.parse(dec);
          targetUrl = p.webhookUrl;
        } catch {}
      }
    }

    if (!targetUrl) {
      return NextResponse.json(
        { success: false, error: "No Slack Incoming Webhook URL configured" },
        { status: 400 }
      );
    }

    const testPayload = buildSlackFindingAlert(
      "https://test-target.wraithjs.local",
      "test-slack-verification-scan",
      { newCount: 1, resolvedCount: 0, unchangedCount: 3 },
      [
        {
          id: "test-slack-finding",
          category: "Test Secret Token",
          severity: "high",
          redactedValue: "xoxb-****************1234",
          fileLine: "client.bundle.js:42",
        },
      ]
    );

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(testPayload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (res.ok) {
      return NextResponse.json({
        success: true,
        message: "Slack test message sent successfully!",
      });
    } else {
      const errorText = await res.text().catch(() => "");
      return NextResponse.json(
        {
          success: false,
          error: `Slack rejected webhook with HTTP ${res.status}: ${errorText || res.statusText}`,
        },
        { status: 400 }
      );
    }
  } catch (err: any) {
    console.error("[SlackTestAPI] Error sending test alert:", err);
    return NextResponse.json(
      { success: false, error: err?.name === "AbortError" ? "Request timed out (10s)" : err?.message || "Failed to dispatch Slack alert" },
      { status: 500 }
    );
  }
}
