import { NextRequest, NextResponse } from "next/server";
import { getStoredAIConfig } from "@/lib/ai/aiConfig";
import { getAIAdapter } from "@wraithjs/shared";

export async function POST(req: NextRequest) {
  try {
    const { code } = (await req.json()) as { code?: string };

    if (!code || code.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: "Missing required 'code' snippet" },
        { status: 400 }
      );
    }

    const config = await getStoredAIConfig();
    if (!config || !config.enabled) {
      return NextResponse.json(
        { success: false, error: "AI Security Intelligence is not enabled in Settings." },
        { status: 400 }
      );
    }

    const adapter = getAIAdapter(config.provider);
    const result = await adapter.deobfuscateCode(config, code);

    return NextResponse.json({
      success: true,
      deobfuscated: result.deobfuscated,
      explanation: result.explanation,
    });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: errMsg }, { status: 500 });
  }
}
