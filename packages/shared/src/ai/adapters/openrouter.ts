import { OpenAICompatibleAdapter } from "./openaiCompatible.js";
import { DEFAULT_AI_ENDPOINTS, DEFAULT_AI_MODELS } from "../types.js";

export class OpenRouterAdapter extends OpenAICompatibleAdapter {
  constructor() {
    super(
      "openrouter",
      DEFAULT_AI_ENDPOINTS.openrouter,
      DEFAULT_AI_MODELS.openrouter,
      {
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "WraithJS",
      }
    );
  }
}
