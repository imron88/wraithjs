import React from "react";
import { getPublicAIConfig } from "@/lib/ai/aiConfig";
import { AiProvidersClient } from "./AiProvidersClient";

export const metadata = {
  title: "AI Security Intelligence Settings | WraithJS",
  description: "Configure local Ollama or BYO cloud AI keys with AES-256-GCM encryption at rest.",
};

export default async function AiProvidersPage() {
  const config = await getPublicAIConfig();

  return (
    <div className="max-w-4xl mx-auto">
      <AiProvidersClient initialConfig={config} />
    </div>
  );
}
