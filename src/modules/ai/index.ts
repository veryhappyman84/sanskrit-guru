import type { ServerEnv } from "@/modules/config/env";
import { createAIGateway, type AIGateway } from "./gateway";
import { AnthropicProvider, OllamaProvider, OpenAIProvider } from "./providers/http-adapters";
import { MockProvider } from "./providers/mock";

export { createAIGateway, type AIGateway } from "./gateway";
export { AIGatewayError } from "./errors";
export { MockProvider } from "./providers/mock";
export { AnthropicProvider, OllamaProvider, OpenAIProvider } from "./providers/http-adapters";
export type * from "./types";

/** Build the gateway from validated environment. Swapping providers is config-only. */
export function createAIGatewayFromEnv(env: ServerEnv): AIGateway {
  return createAIGateway({
    defaultProvider: env.AI_DEFAULT_PROVIDER,
    allowPaidCalls: env.AI_ALLOW_PAID_CALLS,
    providers: [
      new MockProvider(),
      new OllamaProvider({ baseUrl: env.OLLAMA_BASE_URL, model: env.OLLAMA_MODEL }),
      new OpenAIProvider({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL }),
      new AnthropicProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL }),
    ],
  });
}
