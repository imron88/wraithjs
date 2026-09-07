import { OpenAICompatibleAdapter } from "./openaiCompatible.js";
import { DEFAULT_AI_ENDPOINTS, DEFAULT_AI_MODELS } from "../types.js";

export class GrokAdapter extends OpenAICompatibleAdapter {
  constructor() {
    super("grok", DEFAULT_AI_ENDPOINTS.grok, DEFAULT_AI_MODELS.grok);
  }
}
