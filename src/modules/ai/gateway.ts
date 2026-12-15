import { aiProvenance } from "@/modules/content/provenance";
import { AIGatewayError } from "./errors";
import type { AIGeneration, AIProvider, GenerateRequest, ProviderId } from "./types";

export interface AIGatewayOptions {
  providers: AIProvider[];
  defaultProvider: ProviderId;
  /** Must be explicitly true to reach paid providers. Defaults to false. */
  allowPaidCalls?: boolean;
  now?: () => Date;
}

export interface AIGateway {
  readonly defaultProvider: ProviderId;
  listProviders(): Array<{ id: ProviderId; isPaid: boolean; configured: boolean }>;
  generate(
    request: GenerateRequest,
    options?: { provider?: ProviderId; signal?: AbortSignal },
  ): Promise<AIGeneration>;
}

export function createAIGateway(options: AIGatewayOptions): AIGateway {
  const registry = new Map<ProviderId, AIProvider>();
  for (const p of options.providers) registry.set(p.id, p);

  const allowPaid = options.allowPaidCalls === true;
  const now = options.now ?? (() => new Date());

  if (!registry.has(options.defaultProvider)) {
    throw new AIGatewayError(
      `Default provider "${options.defaultProvider}" is not registered.`,
      "unknown_provider",
      options.defaultProvider,
    );
  }

  return {
    defaultProvider: options.defaultProvider,

    listProviders() {
      return [...registry.values()].map((p) => ({
        id: p.id,
        isPaid: p.isPaid,
        configured: p.isConfigured(),
      }));
    },

    async generate(request, opts) {
      const id = opts?.provider ?? options.defaultProvider;
      const provider = registry.get(id);
      if (!provider) {
        throw new AIGatewayError(`Unknown provider "${id}".`, "unknown_provider", id);
      }
      if (provider.isPaid && !allowPaid) {
        throw new AIGatewayError(
          `Paid provider "${id}" is blocked: set AI_ALLOW_PAID_CALLS=true only with explicit authorization.`,
          "paid_calls_disabled",
          id,
        );
      }
      if (!provider.isConfigured()) {
        throw new AIGatewayError(
          `Provider "${id}" is not configured.`,
          "provider_not_configured",
          id,
        );
      }

      const result = await provider.generate(request, opts?.signal);
      return {
        text: result.text,
        provenance: aiProvenance(`${provider.id}:${result.model}`, now()),
      };
    },
  };
}
