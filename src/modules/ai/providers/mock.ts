import type { AIProvider, GenerateRequest, ProviderResult } from "../types";

/**
 * Deterministic offline provider for development and tests.
 * It never contacts the network and clearly labels its output as mock text.
 */
export class MockProvider implements AIProvider {
  readonly id = "mock" as const;
  readonly isPaid = false;

  constructor(private readonly reply?: (req: GenerateRequest) => string) {}

  isConfigured(): boolean {
    return true;
  }

  async generate(request: GenerateRequest): Promise<ProviderResult> {
    const last = request.messages.at(-1)?.content ?? "";
    const text = this.reply ? this.reply(request) : `[mock:${request.purpose}] ${last}`;
    return {
      text,
      model: "mock-1",
      usage: { inputTokens: last.length, outputTokens: text.length },
    };
  }
}
