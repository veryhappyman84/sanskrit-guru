import type { MaterialProvenance } from "@/modules/content/provenance";

export type ProviderId = "openai" | "anthropic" | "ollama" | "mock";

export type AIRole = "system" | "user" | "assistant";

export interface AIMessage {
  role: AIRole;
  content: string;
}

/** Why the model is being called. Used for routing, limits and audit logs. */
export type AIPurpose =
  | "tutor_chat"
  | "exercise_generation"
  | "explanation"
  | "health_probe";

export interface GenerateRequest {
  messages: AIMessage[];
  purpose: AIPurpose;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface ProviderResult {
  text: string;
  model: string;
  usage?: { inputTokens: number; outputTokens: number };
}

/**
 * Contract every provider adapter implements. Adapters are interchangeable:
 * application code only talks to the gateway, never to a provider directly.
 */
export interface AIProvider {
  readonly id: ProviderId;
  /** True when calls cost money (cloud APIs). Gateway blocks these unless explicitly allowed. */
  readonly isPaid: boolean;
  isConfigured(): boolean;
  generate(request: GenerateRequest, signal?: AbortSignal): Promise<ProviderResult>;
}

/** What the gateway returns: AI text is ALWAYS wrapped with provenance. */
export interface AIGeneration {
  text: string;
  provenance: MaterialProvenance & { origin: "ai_generated" };
}
