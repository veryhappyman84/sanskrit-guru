# AI Gateway

All AI usage goes through one gateway (`src/modules/ai`). Application code never calls a provider SDK or HTTP API directly.

## Interfaces

```ts
interface AIProvider {
  readonly id: "openai" | "anthropic" | "ollama" | "mock";
  readonly isPaid: boolean;
  isConfigured(): boolean;
  generate(req: GenerateRequest, signal?: AbortSignal): Promise<ProviderResult>;
}

interface AIGateway {
  defaultProvider: ProviderId;
  listProviders(): { id; isPaid; configured }[];
  generate(req, { provider?, signal? }): Promise<AIGeneration>; // text + provenance
}
```

`GenerateRequest` contains `messages` (system/user/assistant), a `purpose` (`tutor_chat`, `exercise_generation`, `explanation`, `health_probe`), and optional `maxOutputTokens` and `temperature`.

## Providers (Stage 00 status)

| Provider | Paid | Status |
| --- | --- | --- |
| `mock` | no | **Implemented.** Deterministic and offline. Default. |
| `ollama` | no (local) | Interface + config check. Network call **not implemented**. |
| `openai` | **yes** | Interface + config check. Network call **not implemented**. |
| `anthropic` | **yes** | Interface + config check. Network call **not implemented**. |

In Stage 00 the HTTP adapters throw `AIGatewayError("not_implemented")`. A unit test asserts that no `fetch` happens.

## Safety gates (in order)

1. **Unknown provider** → `unknown_provider`.
2. **Paid provider while `AI_ALLOW_PAID_CALLS` ≠ `"true"`** → `paid_calls_disabled`. The provider is never invoked.
3. **Provider not configured** (missing key or model) → `provider_not_configured`.

`AI_ALLOW_PAID_CALLS` accepts only `true` or `false`. Any other value fails env validation.

## Provenance

Every gateway result is wrapped as:

```json
{ "text": "...", "provenance": {
  "origin": "ai_generated",
  "contributors": [{ "name": "provider:model", "kind": "ai", "role": "author" }],
  "sources": [], "license": { "id": "unspecified" },
  "review": { "status": "unverified" }, "aiCrossChecks": [],
  "revisions": [{ "revision": 1, "at": "ISO", "by": "provider:model", "summary": "generated" }] } }
```

This is the common material provenance model (A-006, `src/modules/content/provenance.ts`). AI text cannot be presented as verified without a recorded **human** review (`isPresentableAsVerified`). In the database, AI output lands in `ai_generations` (immutable, human review queue). AI cross-validation of other material is stored in `ai_cross_checks` and never changes review status (owner decision 4).

## Swapping providers

Swapping is configuration only:

```
AI_DEFAULT_PROVIDER=ollama
OLLAMA_MODEL=<local model name>
```

New providers implement `AIProvider` and are registered in `createAIGatewayFromEnv`.

## Planned (Stage 04)

- Real HTTP adapters, Ollama first. Cloud providers only after explicit owner authorization.
- Per-user and global rate and cost limits, token accounting, timeouts and retries.
- Prompt templates under version control, with Sanskrit-specific system prompts that require Devanagari + IAST output.
- Logging of generations to `ai_generations` without personal data beyond the user id.
- An evaluation set (reviewed examples) to compare providers before switching defaults.
