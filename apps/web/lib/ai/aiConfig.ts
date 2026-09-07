import { prisma } from "@wraithjs/db";
import {
  encryptData,
  decryptData,
  redactSecret,
  type AIConfig,
  type PublicAIConfig,
  type AIProvider,
  DEFAULT_AI_ENDPOINTS,
  DEFAULT_AI_MODELS,
} from "@wraithjs/shared";

const AI_CONFIG_KEY = "ai_config";

/**
 * Loads stored AI configuration from Setting table, decrypting API key in memory (AES-256-GCM).
 */
export async function getStoredAIConfig(): Promise<AIConfig | null> {
  const row = await prisma.setting.findUnique({
    where: { key: AI_CONFIG_KEY },
  });

  if (!row || !row.value) {
    return null;
  }

  try {
    const parsed = JSON.parse(row.value) as {
      provider?: AIProvider;
      model?: string;
      endpoint?: string;
      enabled?: boolean;
      ghostModeEnabled?: boolean;
    };

    const provider: AIProvider = parsed.provider || "ollama";
    let apiKey: string | undefined = undefined;

    if (row.encryptedValue) {
      try {
        apiKey = decryptData(row.encryptedValue);
      } catch (e) {
        console.error("[AIConfig] Failed to decrypt AI API key:", e);
      }
    }

    return {
      provider,
      model: parsed.model || DEFAULT_AI_MODELS[provider] || "llama3",
      endpoint: parsed.endpoint || DEFAULT_AI_ENDPOINTS[provider],
      enabled: parsed.enabled ?? false,
      ghostModeEnabled: parsed.ghostModeEnabled ?? false,
      apiKey,
    };
  } catch (err) {
    console.error("[AIConfig] Failed to parse ai_config setting:", err);
    return null;
  }
}

/**
 * Returns public AI config safe for frontend UI consumption.
 * Never returns plaintext API key.
 */
export async function getPublicAIConfig(): Promise<PublicAIConfig> {
  const config = await getStoredAIConfig();

  if (!config) {
    return {
      provider: "ollama",
      model: DEFAULT_AI_MODELS.ollama,
      endpoint: DEFAULT_AI_ENDPOINTS.ollama,
      enabled: false,
      ghostModeEnabled: false,
      hasApiKey: false,
      maskedApiKey: "",
    };
  }

  const hasApiKey = Boolean(config.apiKey && config.apiKey.trim().length > 0);
  const maskedApiKey = hasApiKey && config.apiKey ? redactSecret(config.apiKey) : "";

  return {
    provider: config.provider,
    model: config.model,
    endpoint: config.endpoint,
    enabled: config.enabled,
    ghostModeEnabled: config.ghostModeEnabled ?? false,
    hasApiKey,
    maskedApiKey,
  };
}

export interface SaveAIConfigInput {
  provider: AIProvider;
  model: string;
  endpoint?: string;
  enabled: boolean;
  ghostModeEnabled?: boolean;
  apiKey?: string;
}

/**
 * Saves AI configuration with AES-256-GCM encrypted API key at rest (Rule #8).
 */
export async function saveAIConfig(input: SaveAIConfigInput): Promise<void> {
  const existing = await prisma.setting.findUnique({
    where: { key: AI_CONFIG_KEY },
  });

  let encryptedValue: string | null = existing?.encryptedValue || null;

  // If new API key provided, encrypt it
  if (input.apiKey && input.apiKey.trim().length > 0) {
    encryptedValue = encryptData(input.apiKey.trim());
  } else if (input.apiKey === "") {
    // Explicit empty string indicates removal of key
    encryptedValue = null;
  }

  const valuePayload = JSON.stringify({
    provider: input.provider,
    model: input.model || DEFAULT_AI_MODELS[input.provider],
    endpoint: input.endpoint || DEFAULT_AI_ENDPOINTS[input.provider],
    enabled: Boolean(input.enabled),
    ghostModeEnabled: Boolean(input.ghostModeEnabled),
  });

  await prisma.setting.upsert({
    where: { key: AI_CONFIG_KEY },
    create: {
      key: AI_CONFIG_KEY,
      value: valuePayload,
      encryptedValue,
    },
    update: {
      value: valuePayload,
      encryptedValue,
    },
  });
}
