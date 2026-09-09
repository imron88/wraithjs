import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { encryptData, decryptData } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

function maskApiKey(key: string): string {
  if (!key || key.length < 8) return "••••••••••••";
  const suffix = key.slice(-4);
  return `••••••••••••${suffix}`;
}

/**
 * GET /api/internal/settings/shodan
 * Returns current Shodan integration configuration with masked key (Rule #7, #8).
 */
export async function GET() {
  try {
    const setting = await prisma.setting.findUnique({
      where: { key: "shodan_config" },
    });

    if (!setting) {
      return NextResponse.json({
        success: true,
        data: {
          enabled: false,
          apiKey: "",
          hasConfiguredKey: false,
        },
      });
    }

    let parsed: { apiKey?: string; enabled?: boolean } = {};
    if (setting.encryptedValue) {
      try {
        const decrypted = decryptData(setting.encryptedValue);
        parsed = JSON.parse(decrypted);
      } catch (err) {
        console.error("Failed to decrypt Shodan config:", err);
      }
    }

    const hasKey = Boolean(parsed.apiKey && parsed.apiKey.trim().length > 0);

    return NextResponse.json({
      success: true,
      data: {
        enabled: Boolean(parsed.enabled),
        apiKey: hasKey ? maskApiKey(parsed.apiKey!) : "",
        hasConfiguredKey: hasKey,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load Shodan settings" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/internal/settings/shodan
 * Saves or updates Shodan API configuration with AES-256-GCM encryption at rest (Rule #8).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { apiKey, enabled } = body;

    // Load existing config
    const existing = await prisma.setting.findUnique({
      where: { key: "shodan_config" },
    });

    let existingApiKey = "";
    if (existing?.encryptedValue) {
      try {
        const decrypted = decryptData(existing.encryptedValue);
        const parsed = JSON.parse(decrypted);
        existingApiKey = parsed.apiKey || "";
      } catch {}
    }

    let finalKey = existingApiKey;
    if (typeof apiKey === "string" && apiKey.trim().length > 0) {
      // If not masked placeholder, update key
      if (!apiKey.includes("••••")) {
        finalKey = apiKey.trim();
      }
    }

    const finalEnabled = typeof enabled === "boolean" ? enabled : true;

    const payload = {
      apiKey: finalKey,
      enabled: finalEnabled,
    };

    const encryptedValue = encryptData(JSON.stringify(payload));

    await prisma.setting.upsert({
      where: { key: "shodan_config" },
      update: {
        encryptedValue,
        value: null, // Never store in plaintext
      },
      create: {
        key: "shodan_config",
        encryptedValue,
        value: null,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Shodan configuration saved successfully.",
      data: {
        enabled: finalEnabled,
        apiKey: finalKey ? maskApiKey(finalKey) : "",
        hasConfiguredKey: Boolean(finalKey),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to save Shodan settings" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/internal/settings/shodan
 * Clears Shodan API configuration.
 */
export async function DELETE() {
  try {
    await prisma.setting.deleteMany({
      where: { key: "shodan_config" },
    });

    return NextResponse.json({
      success: true,
      message: "Shodan integration removed.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to clear Shodan settings" },
      { status: 500 }
    );
  }
}
