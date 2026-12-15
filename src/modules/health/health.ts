import type { AIGateway } from "@/modules/ai/gateway";
import type { DataBackend } from "@/modules/data/repositories";

export interface HealthReport {
  status: "ok" | "degraded";
  service: "sanskrit-guru";
  version: string;
  timestamp: string;
  checks: {
    data: { backend: DataBackend["kind"]; ok: boolean };
    ai: { defaultProvider: string; configured: boolean };
  };
}

/**
 * Pure health computation. Does not call any AI provider (no paid calls),
 * and never includes secrets or configuration values in the output.
 */
export async function getHealthReport(deps: {
  data: DataBackend;
  ai: AIGateway;
  version: string;
  now?: () => Date;
}): Promise<HealthReport> {
  const dataOk = await deps.data.ping().catch(() => false);
  const provider = deps.ai.listProviders().find((p) => p.id === deps.ai.defaultProvider);
  const aiConfigured = provider?.configured ?? false;

  return {
    status: dataOk && aiConfigured ? "ok" : "degraded",
    service: "sanskrit-guru",
    version: deps.version,
    timestamp: (deps.now?.() ?? new Date()).toISOString(),
    checks: {
      data: { backend: deps.data.kind, ok: dataOk },
      ai: { defaultProvider: deps.ai.defaultProvider, configured: aiConfigured },
    },
  };
}
