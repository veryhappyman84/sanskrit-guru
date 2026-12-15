# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased] — Stage 00: Foundation

### Added
- Next.js 16.5.1 (App Router, Cache Components) + React 19 + TypeScript 5.9 (strict) + Tailwind CSS 4. Node 24 LTS pinned.
- Localized app shell for English and Russian (`/en`, `/ru`), with `Accept-Language` redirect from `/` via `proxy.ts`.
- Devanagari ⇄ IAST rule-based transliteration and script helpers. Script preview component.
- AI gateway with provider interface and adapters for mock (implemented), Ollama, OpenAI and Anthropic (interfaces only). Paid calls are blocked by default.
- Content provenance model that separates curated content from AI-generated content.
- Data layer: domain models, repository contracts, in-memory mock backend.
- Supabase/PostgreSQL schema and Row Level Security migrations, plus a verification script with RLS assertions.
- `GET /api/health` endpoint.
- Environment validation (zod) and `.env.example`.
- Security headers. `X-Powered-By` disabled.
- Vitest unit and component tests. Playwright E2E smoke tests.
- GitHub Actions CI: quality, e2e, db-migrations and secrets-scan jobs.
- Documentation: README, AGENTS, PRODUCT_VISION, ARCHITECTURE, ROADMAP, CURRICULUM, DATA_MODEL, AI_GATEWAY, SECURITY, ACCEPTANCE_CRITERIA, OPEN_ISSUES.
