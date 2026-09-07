import { NextRequest, NextResponse } from "next/server";
import { getStoredAIConfig } from "@/lib/ai/aiConfig";
import { getAIAdapter, type AIConfig, type AIProvider } from "@wraithjs/shared";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Partial<AIConfig>;
    const stored = await getStoredAIConfig();

    const provider: AIProvider = (body.provider || stored?.provider || "ollama") as AIProvider;
    const model = body.model || stored?.model || "";
    const endpoint = body.endpoint || stored?.endpoint;
    // Rule #8: Prefer supplied key in request (e.g. while editing in form); otherwise fall back to stored decrypted key
    const apiKey = body.apiKey !== undefined && body.apiKey !== "" ? body.apiKey : stored?.apiKey;

    const config: AIConfig = {
      provider,
      model,
      endpoint,
      enabled: true,
      apiKey,
    };

    const adapter = getAIAdapter(provider);
    const result = await adapter.testConnection(config);

    return NextResponse.json({
      success: result.success,
      message: result.message,
      model: result.model,
      provider,
    });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, message: `Test connection error: ${errMsg}` }, { status: 500 });
  }
}
