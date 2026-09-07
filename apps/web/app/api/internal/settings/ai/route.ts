import { NextRequest, NextResponse } from "next/server";
import { getPublicAIConfig, saveAIConfig, type SaveAIConfigInput } from "@/lib/ai/aiConfig";
import { getSupportedAIProviders, type AIProvider } from "@wraithjs/shared";

export async function GET() {
  try {
    const config = await getPublicAIConfig();
    return NextResponse.json({ success: true, config });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: errMsg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SaveAIConfigInput;

    if (!body.provider) {
      return NextResponse.json({ success: false, error: "Missing required 'provider'" }, { status: 400 });
    }

    const supported = getSupportedAIProviders();
    if (!supported.includes(body.provider as AIProvider)) {
      return NextResponse.json(
        { success: false, error: `Invalid provider. Supported: ${supported.join(", ")}` },
        { status: 400 }
      );
    }

    await saveAIConfig(body);
    const updated = await getPublicAIConfig();

    return NextResponse.json({ success: true, config: updated });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: errMsg }, { status: 500 });
  }
}
