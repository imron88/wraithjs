import { OpenAICompatibleAdapter } from "./openaiCompatible.js";
import { DEFAULT_AI_ENDPOINTS, DEFAULT_AI_MODELS } from "../types.js";

export class OpenAIAdapter extends OpenAICompatibleAdapter {
  constructor() {
    super("openai", DEFAULT_AI_ENDPOINTS.openai, DEFAULT_AI_MODELS.openai);
  }
}
