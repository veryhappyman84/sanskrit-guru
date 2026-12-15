import type { ProviderId } from "./types";

export class AIGatewayError extends Error {
  constructor(
    message: string,
    readonly code:
      | "unknown_provider"
      | "provider_not_configured"
      | "paid_calls_disabled"
      | "not_implemented",
    readonly provider?: ProviderId,
  ) {
    super(message);
    this.name = "AIGatewayError";
  }
}
