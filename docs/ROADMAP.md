# Roadmap

Each stage ends with a pull request, a report and **explicit owner approval** before the next stage starts. The scope of later stages is indicative and is refined at each stage's kickoff.

| Stage | Name | Scope (indicative) |
| --- | --- | --- |
| **00** | **Foundation** | Next.js/TS/Tailwind setup, modular architecture, AI gateway interfaces, en/ru i18n, Devanagari/IAST support, Supabase schema + RLS design, lint/typecheck/tests/CI, docs. |
| **00.1** | **Audit remediation** | RLS role protection, review-integrity triggers, transliteration diagnostics, CSP, reference dataset, provenance model. *(this stage)* |
| **01** | **Devanagari Academy** | Alphabet dataset, explorer, symbol pages, writing studio, exercises, flashcards, local progress, en/ru, Sacred Futurism UI. *(this stage — development preview; content unreviewed)* |
| 02 | Auth & persistence | Supabase project (owner-approved), auth, real `DataBackend` adapter, profiles, applied migrations, progress saving. **Mandatory:** nonce-based strict CSP on authenticated routes (SECURITY.md) and DB security tests re-run on real Supabase. |
| 03 | Curriculum engine | Lesson block format, exercise types, spaced review scheduling, placement check. |
| 04 | AI tutor (gated) | Real provider adapters (Ollama first, cloud only with authorization), prompt templates, cost limits, review queue for AI output. |
| 05 | Linguistic validation | Reviewer workflow and UI, validation rules (script, sandhi checks where feasible), QA dataset. |
| 06 | Gamification | XP, streaks, milestones, anti-abuse rules. |
| 07 | Voice (listening) | Audio for curated items (recorded or validated TTS), playback UI. |
| 08 | Voice (speaking) | Speech capture and pronunciation feedback, **only with a validated evaluation method**. |
| 09 | Library | Public-domain texts, passage reader, word-by-word notes, own translations. |
| 10 | Hardening & launch | Accessibility audit, performance, observability, privacy policy, deployment to Vercel + Supabase. **Mandatory:** final CSP decision for public static pages. |

## Stage 00 exit criteria

See [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md).
