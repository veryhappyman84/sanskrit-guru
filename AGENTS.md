<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Project rules for AI agents and contributors

## Process

1. Work in stages (see `docs/ROADMAP.md`). **Do not start the next stage without explicit approval** from the project owner.
2. Every stage is developed on its own branch (`stage-NN-<name>`). **No direct commits to `main`.**
3. Open a pull request for review. **Never merge a PR automatically. Never force-push.**
4. Each stage ends with a report: what was done, real check results, problems and how they were solved, open questions, and the next-stage plan.
5. Any deviation from the stage specification goes in `docs/OPEN_ISSUES.md`.

## Honesty

- **Never fabricate test results, CI status or metrics.** Report actual counts and say when something did not run.
- Do not claim Sanskrit pronunciation accuracy is verified unless appropriate testing exists.
- State assumptions and limitations explicitly in the docs.

## Security and cost

- **No secrets in the repository.** Use `.env.local` (git-ignored). Keep `.env.example` free of real values.
- **No paid API calls without explicit authorization.** Keep `AI_ALLOW_PAID_CALLS=false`. Tests must never reach the network.
- Never log environment values or include them in error messages or API responses.
- The Supabase service-role key is server-only. Never import `src/server/*` into client components.

## Content

- Educational content must be **original**. Approved references are listed in `src/modules/content/sources.ts`: Kochergina, Egenes and Coulson (methodology, reference-only); Macdonell and Whitney (grammar, public domain); Monier-Williams (dictionary, public domain). **Never reproduce copyrighted textbooks.** Public-domain material may be used with documented provenance.
- All AI output passes through the AI gateway and carries `ai_generated` / `unverified` provenance. Only a **human** reviewer can verify. AI cross-checks are recorded separately and are never called verification.
- Do not mark anything as linguistically verified. The human reviewer is TBD (see `docs/LINGUISTIC_VALIDATION.md`).
- Devanagari is the canonical form of stored Sanskrit. IAST is stored or derived alongside it. Normalize to NFC.

## Code

- Domain logic lives in `src/modules/*` and must not depend on Next.js. Routes and components stay thin.
- Depend on interfaces (`AIProvider`, `DataBackend`), not concrete adapters. Wire them in `src/server/services.ts`.
- Before pushing, run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:e2e`.
- Every UI string goes in both `en.json` and `ru.json`. The type system enforces identical keys.
