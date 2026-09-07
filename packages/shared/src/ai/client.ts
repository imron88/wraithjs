import type { AIProvider, AIProviderAdapter } from "./types.js";
import { OllamaAdapter } from "./adapters/ollama.js";
import { OpenAIAdapter } from "./adapters/openai.js";
import { AnthropicAdapter } from "./adapters/anthropic.js";
import { GeminiAdapter } from "./adapters/gemini.js";
import { GrokAdapter } from "./adapters/grok.js";
import { OpenRouterAdapter } from "./adapters/openrouter.js";

const adapters: Record<AIProvider, AIProviderAdapter> = {
  ollama: new OllamaAdapter(),
  openai: new OpenAIAdapter(),
  anthropic: new AnthropicAdapter(),
  gemini: new GeminiAdapter(),
  grok: new GrokAdapter(),
  openrouter: new OpenRouterAdapter(),
};

/**
 * Get the AIProviderAdapter instance for a given provider.
 */
export function getAIAdapter(provider: AIProvider): AIProviderAdapter {
  const adapter = adapters[provider];
  if (!adapter) {
    throw new Error(`Unsupported AI provider: '${provider}'. Supported: ${Object.keys(adapters).join(", ")}`);
  }
  return adapter;
}

/**
 * Returns all supported AI providers.
 */
export function getSupportedAIProviders(): AIProvider[] {
  return ["ollama", "openai", "anthropic", "gemini", "grok", "openrouter"];
}
