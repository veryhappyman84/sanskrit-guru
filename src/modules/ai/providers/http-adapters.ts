import { AIGatewayError } from "../errors";
import type { AIProvider, GenerateRequest, ProviderId, ProviderResult } from "../types";

export interface HttpProviderConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

/**
 * Stage 00: adapters expose the final interface and configuration checks,
 * but the network call is deliberately NOT implemented. No request can leave
 * the process from here, so no paid call can happen by accident.
 * The real HTTP implementation is planned for a later stage (see ROADMAP.md).
 */
abstract class HttpProviderAdapter implements AIProvider {
  abstract readonly id: ProviderId;
  abstract readonly isPaid: boolean;

  constructor(protected readonly config: HttpProviderConfig) {}

  abstract isConfigured(): boolean;

  async generate(_request: GenerateRequest, _signal?: AbortSignal): Promise<ProviderResult> {
    throw new AIGatewayError(
      `Provider "${this.id}" network adapter is not implemented in Stage 00.`,
      "not_implemented",
      this.id,
    );
  }
}

export class OpenAIProvider extends HttpProviderAdapter {
  readonly id = "openai" as const;
  readonly isPaid = true;
  isConfigured(): boolean {
    return Boolean(this.config.apiKey && this.config.model);
  }
}

export class AnthropicProvider extends HttpProviderAdapter {
  readonly id = "anthropic" as const;
  readonly isPaid = true;
  isConfigured(): boolean {
    return Boolean(this.config.apiKey && this.config.model);
  }
}

/** Ollama runs locally; no API key, no per-call cost. */
export class OllamaProvider extends HttpProviderAdapter {
  readonly id = "ollama" as const;
  readonly isPaid = false;
  isConfigured(): boolean {
    return Boolean(this.config.baseUrl && this.config.model);
  }
}
