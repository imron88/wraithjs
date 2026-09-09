import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@wraithjs/db";
import { decryptData } from "@wraithjs/shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/internal/settings/shodan/test
 * Validates Shodan API key against api.shodan.io/api-info.
 */
export async function POST(req: NextRequest) {
  try {
    let apiKey = "";

    try {
      const body = await req.json().catch(() => ({}));
      if (body.apiKey && !body.apiKey.includes("••••")) {
        apiKey = body.apiKey.trim();
      }
    } catch {}

    if (!apiKey) {
      const setting = await prisma.setting.findUnique({
        where: { key: "shodan_config" },
      });
      if (setting?.encryptedValue) {
        try {
          const decrypted = decryptData(setting.encryptedValue);
          const parsed = JSON.parse(decrypted);
          apiKey = parsed.apiKey || "";
        } catch {}
      }
    }

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "No Shodan API key configured or provided." },
        { status: 400 }
      );
    }

    const testUrl = `https://api.shodan.io/api-info?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(testUrl, {
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return NextResponse.json(
        {
          success: false,
          error: `Shodan API error (HTTP ${res.status}): ${text || res.statusText}`,
        },
        { status: 400 }
      );
    }

    const info = (await res.json()) as { plan?: string; scan_credits?: number };

    return NextResponse.json({
      success: true,
      message: "Successfully connected to Shodan API!",
      plan: info.plan || "Community / Standard",
      scanCredits: typeof info.scan_credits === "number" ? info.scan_credits : undefined,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: `Could not connect to Shodan API: ${err?.message || "Network timeout or unreachable"}`,
      },
      { status: 500 }
    );
  }
}
