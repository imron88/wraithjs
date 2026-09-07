import { NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { encryptData, decryptData } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * Mask a Slack webhook URL for UI preview (e.g. https://hooks.slack.com/...••••1234).
 */
function maskSlackUrl(url: string): string {
  if (!url || url.length < 20) return "••••••••••••";
  const prefix = url.slice(0, 30);
  const suffix = url.slice(-6);
  return `${prefix}••••${suffix}`;
}

/**
 * GET /api/internal/settings/slack — Get Slack integration settings.
 */
export async function GET() {
  try {
    const setting = await prisma.setting.findUnique({
      where: { key: "slack_config" },
    });

    if (!setting) {
      return NextResponse.json({
        success: true,
        data: {
          enabled: false,
          webhookUrl: "",
          hasConfiguredUrl: false,
          channel: "#security-alerts",
          notifyOnNewFindingsOnly: true,
        },
      });
    }

    let parsed: any = {};
    let rawUrl = "";

    if (setting.encryptedValue) {
      try {
        const decrypted = decryptData(setting.encryptedValue);
        parsed = JSON.parse(decrypted);
        rawUrl = parsed.webhookUrl || "";
      } catch {}
    } else if (setting.value) {
      try {
        parsed = JSON.parse(setting.value);
        rawUrl = parsed.webhookUrl || "";
      } catch {}
    }

    return NextResponse.json({
      success: true,
      data: {
        enabled: Boolean(parsed.enabled),
        webhookUrl: rawUrl ? maskSlackUrl(rawUrl) : "",
        hasConfiguredUrl: Boolean(rawUrl),
        channel: parsed.channel || "#security-alerts",
        notifyOnNewFindingsOnly: parsed.notifyOnNewFindingsOnly ?? true,
      },
    });
  } catch (err: any) {
    console.error("[SlackSettingsAPI] Error fetching settings:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/internal/settings/slack — Save Slack integration settings.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { enabled, webhookUrl, channel, notifyOnNewFindingsOnly } = body;

    // Fetch existing settings to preserve URL if not changed
    const existing = await prisma.setting.findUnique({
      where: { key: "slack_config" },
    });

    let effectiveUrl = "";
    if (existing?.encryptedValue) {
      try {
        const dec = decryptData(existing.encryptedValue);
        const p = JSON.parse(dec);
        effectiveUrl = p.webhookUrl || "";
      } catch {}
    }

    // If new URL provided and not masked
    if (webhookUrl && typeof webhookUrl === "string" && !webhookUrl.includes("••••")) {
      try {
        const parsedUrl = new URL(webhookUrl);
        if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
          return NextResponse.json({ success: false, error: "Invalid URL protocol" }, { status: 400 });
        }
        effectiveUrl = webhookUrl.trim();
      } catch {
        return NextResponse.json({ success: false, error: "Invalid webhook URL format" }, { status: 400 });
      }
    }

    const configData = {
      enabled: Boolean(enabled),
      webhookUrl: effectiveUrl,
      channel: (channel && typeof channel === "string") ? channel.trim() : "#security-alerts",
      notifyOnNewFindingsOnly: notifyOnNewFindingsOnly ?? true,
    };

    const encryptedValue = encryptData(JSON.stringify(configData));

    await prisma.setting.upsert({
      where: { key: "slack_config" },
      update: {
        encryptedValue,
        value: JSON.stringify({
          enabled: configData.enabled,
          channel: configData.channel,
          notifyOnNewFindingsOnly: configData.notifyOnNewFindingsOnly,
          hasConfiguredUrl: Boolean(effectiveUrl),
        }),
      },
      create: {
        key: "slack_config",
        encryptedValue,
        value: JSON.stringify({
          enabled: configData.enabled,
          channel: configData.channel,
          notifyOnNewFindingsOnly: configData.notifyOnNewFindingsOnly,
          hasConfiguredUrl: Boolean(effectiveUrl),
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Slack integration settings updated successfully",
      data: {
        enabled: configData.enabled,
        webhookUrl: effectiveUrl ? maskSlackUrl(effectiveUrl) : "",
        hasConfiguredUrl: Boolean(effectiveUrl),
        channel: configData.channel,
        notifyOnNewFindingsOnly: configData.notifyOnNewFindingsOnly,
      },
    });
  } catch (err: any) {
    console.error("[SlackSettingsAPI] Error saving settings:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
