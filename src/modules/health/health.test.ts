import { describe, expect, it } from "vitest";
import { MockProvider, OllamaProvider, createAIGateway } from "@/modules/ai";
import { createMockBackend, type DataBackend } from "@/modules/data";
import { getHealthReport } from "./health";

const now = () => new Date("2026-01-01T00:00:00.000Z");

describe("health report", () => {
  it("is ok with mock backend and mock AI", async () => {
    const report = await getHealthReport({
      data: createMockBackend(),
      ai: createAIGateway({ providers: [new MockProvider()], defaultProvider: "mock" }),
      version: "0.1.0",
      now,
    });
    expect(report).toEqual({
      status: "ok",
      service: "sanskrit-guru",
      version: "0.1.0",
      timestamp: "2026-01-01T00:00:00.000Z",
      checks: { data: { backend: "mock", ok: true }, ai: { defaultProvider: "mock", configured: true } },
    });
  });

  it("is degraded when the data backend fails", async () => {
    const failing: DataBackend = { ...createMockBackend(), ping: async () => Promise.reject(new Error("down")) };
    const report = await getHealthReport({
      data: failing,
      ai: createAIGateway({ providers: [new MockProvider()], defaultProvider: "mock" }),
      version: "0.1.0",
    });
    expect(report.status).toBe("degraded");
    expect(report.checks.data.ok).toBe(false);
  });

  it("is degraded when the default AI provider is not configured", async () => {
    const report = await getHealthReport({
      data: createMockBackend(),
      ai: createAIGateway({ providers: [new OllamaProvider({})], defaultProvider: "ollama" }),
      version: "0.1.0",
    });
    expect(report.status).toBe("degraded");
  });
});
