import { describe, expect, it, vi } from "vitest";
import { parseServerEnv } from "@/modules/config/env";
import {
  AIGatewayError,
  AnthropicProvider,
  MockProvider,
  OllamaProvider,
  OpenAIProvider,
  createAIGateway,
  createAIGatewayFromEnv,
  type AIProvider,
  type GenerateRequest,
} from "./index";

const request: GenerateRequest = {
  purpose: "explanation",
  messages: [{ role: "user", content: "Explain sandhi" }],
};

const fixedNow = () => new Date("2026-01-01T00:00:00.000Z");

function paidSpy(): AIProvider & { generate: ReturnType<typeof vi.fn> } {
  return {
    id: "openai",
    isPaid: true,
    isConfigured: () => true,
    generate: vi.fn(async () => ({ text: "should not be called", model: "x" })),
  };
}

describe("AI gateway", () => {
  it("returns mock output wrapped as unverified AI content", async () => {
    const gw = createAIGateway({ providers: [new MockProvider()], defaultProvider: "mock", now: fixedNow });
    const out = await gw.generate(request);
    expect(out.text).toBe("[mock:explanation] Explain sandhi");
    expect(out.provenance).toMatchObject({
      origin: "ai_generated",
      contributors: [{ name: "mock:mock-1", kind: "ai", role: "author" }],
      review: { status: "unverified" },
      revisions: [{ revision: 1, at: "2026-01-01T00:00:00.000Z" }],
    });
  });

  it("blocks paid providers by default and never calls them", async () => {
    const paid = paidSpy();
    const gw = createAIGateway({ providers: [new MockProvider(), paid], defaultProvider: "mock" });
    await expect(gw.generate(request, { provider: "openai" })).rejects.toMatchObject({
      code: "paid_calls_disabled",
    });
    expect(paid.generate).not.toHaveBeenCalled();
  });

  it("allows paid providers only with explicit opt-in", async () => {
    const paid = paidSpy();
    const gw = createAIGateway({ providers: [paid], defaultProvider: "openai", allowPaidCalls: true });
    await gw.generate(request);
    expect(paid.generate).toHaveBeenCalledOnce();
  });

  it("rejects unknown and unconfigured providers", async () => {
    const gw = createAIGateway({
      providers: [new MockProvider(), new OllamaProvider({ baseUrl: "http://localhost:11434" })],
      defaultProvider: "mock",
    });
    await expect(gw.generate(request, { provider: "anthropic" })).rejects.toMatchObject({
      code: "unknown_provider",
    });
    await expect(gw.generate(request, { provider: "ollama" })).rejects.toMatchObject({
      code: "provider_not_configured",
    });
  });

  it("fails fast when the default provider is not registered", () => {
    expect(() => createAIGateway({ providers: [], defaultProvider: "mock" })).toThrow(AIGatewayError);
  });

  it("Stage 00 HTTP adapters do not perform network calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const adapters = [
      new OpenAIProvider({ apiKey: "test-key", model: "m" }),
      new AnthropicProvider({ apiKey: "test-key", model: "m" }),
      new OllamaProvider({ baseUrl: "http://localhost:11434", model: "m" }),
    ];
    for (const a of adapters) {
      expect(a.isConfigured()).toBe(true);
      await expect(a.generate(request)).rejects.toMatchObject({ code: "not_implemented" });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("marks cloud providers paid and Ollama free", () => {
    expect(new OpenAIProvider({}).isPaid).toBe(true);
    expect(new AnthropicProvider({}).isPaid).toBe(true);
    expect(new OllamaProvider({}).isPaid).toBe(false);
  });

  it("builds from env with mock default and paid calls disabled", () => {
    const gw = createAIGatewayFromEnv(parseServerEnv({}));
    expect(gw.defaultProvider).toBe("mock");
    expect(gw.listProviders().map((p) => p.id).sort()).toEqual(["anthropic", "mock", "ollama", "openai"]);
  });

  it("swaps the default provider through configuration only", async () => {
    const gw = createAIGatewayFromEnv(parseServerEnv({ AI_DEFAULT_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k", ANTHROPIC_MODEL: "m" }));
    expect(gw.defaultProvider).toBe("anthropic");
    await expect(gw.generate(request)).rejects.toMatchObject({ code: "paid_calls_disabled" });
  });
});
