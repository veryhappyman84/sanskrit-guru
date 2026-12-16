# Devanagari Academy (Stage 01)

> **Development preview.** Every explanation is AI-generated and unreviewed (human reviewer TBD). See [LINGUISTIC_VALIDATION.md](LINGUISTIC_VALIDATION.md).

## Screens

| Route | Purpose |
| --- | --- |
| `/{locale}` | Hero with the first letter, a call to action for the next lesson, and the 13-lesson path |
| `/{locale}/alphabet` | Alphabet explorer: vowels (rare ones marked), the 5×5 varga table, semivowels and sibilants, vowel signs, special signs, digits, conjuncts |
| `/{locale}/alphabet/{id}` | Symbol page: big glyph, IAST, Unicode, articulation, explanation, pronunciation description, syllables with all vowel signs, words from the reference list, conjunct components, "mark as learned", provenance label |
| `/{locale}/lessons`, `/{locale}/lessons/{id}` | Lesson path; each lesson = study the signs, then a 10-question quiz (pass ≥ 80 %) |
| `/{locale}/practice` | Free practice: 6 exercise types or mixed; scope: whole alphabet, learned signs, or my mistakes |
| `/{locale}/flashcards` | Flashcards with Leitner boxes 1–5 |
| `/{locale}/write`, `/{locale}/write/{id}` | Writing studio |
| `/{locale}/progress` | Local progress, mistakes to review, reset |
| `/{locale}/content` | Explains the four content labels, with live counts |

The script switch (Devanagari / IAST) in the header changes Sanskrit text across the app and is remembered in the browser. Quizzes always show Devanagari prompts, because they test reading.

## Dataset (D01.1)

`src/modules/devanagari/alphabet.ts`. There are 88 symbols with stable ids:

| Category | Count | Id pattern |
| --- | --- | --- |
| Vowels (common 11, rare 3: ṝ ḷ ḹ) | 14 | `v-a`, `v-aa`, … |
| Consonants by traditional groups (5 vargas, semivowels, sibilants + h) | 33 | `c-ka`, `c-kha`, … |
| Vowel signs (mātrā) | 13 | `m-aa`, `m-i`, … |
| Special signs: anusvāra, visarga, candrabindu, virāma, avagraha, oṃ | 6 | `s-anusvara`, … |
| Digits | 10 | `d-0` … `d-9` |
| Introductory conjuncts | 12 | `j-ksa`, `j-jna`, … |

Each symbol has: Unicode text and code points, IAST, category, localized name, explanation and pronunciation description (en/ru), articulation data (consonants: group, place, manner; vowels: length, place, frequency; signs: position), and provenance.

**What is checked automatically:** completeness and uniqueness, NFC, the Devanagari block, code points, and IAST equal to the deterministic transliterator in both directions. **Not checked:** the linguistic accuracy of the explanations. No bibliography details (edition, page) are claimed.

## Exercises (D01.5)

`src/modules/devanagari/exercises.ts`. Exercises are deterministic and use no AI. A seeded PRNG builds 4-option questions, and answers come from the dataset:

| Type | Question |
| --- | --- |
| `symbol_to_iast` | Which IAST matches this sign? |
| `iast_to_symbol` | Which sign is this? |
| `classify` | Vowel, consonant, vowel sign, special sign, digit or conjunct? |
| `consonant_group` | Which group does this consonant belong to? |
| `matra_recognition` | Which vowel sign is in this syllable? |
| `syllable_reading` | How is this syllable read? |

Feedback with a localized explanation appears immediately after each answer. Lesson quizzes are seeded from the lesson id and the attempt number, so the same attempt always gives the same questions. E2E tests use this to compute the answers independently. Free practice uses a time-based key.

### Correctness rules (A01-002)

Every question has exactly one correct option and no two options look alike. Option ids never reveal the answer. Ambiguous cases are excluded: ॐ is not asked IAST→sign (oṃ can also be written ओं), classification never offers "consonant" for a conjunct or "vowel" for a vowel sign, and group questions never offer a stop group with the same place as the semivowel or sibilant asked about. Digits are compared only with digits. `exercises.audit.test.ts` checks every symbol × every applicable type × 25 seeds against an independent oracle (the transliterator).

Keyboard: keys 1–4 choose an answer. Focus moves to the "next" button, so Enter continues.

## Progress (D01.6)

`src/modules/devanagari/progress.ts`. Stored in `localStorage["sanskrit-guru.progress"]` as JSON, `version: 1`:

```ts
{ version: 1, learnedSymbols: string[], completedLessons: string[],
  quizResults: { id, lessonId, type, total, correct, score, at }[]  // last 100
  mistakes: Record<symbolId, count>, flashcards: Record<symbolId, { box: 1..5, reviews }>,
  writingPractice: Record<symbolId, count>, updatedAt: string | null }
```

- Validated with zod on load. An unversioned legacy shape `{ learned: [] }` is migrated. Invalid JSON or an unknown version is reset, and the user is told.
- Unknown symbol or lesson ids are dropped (ids are stable, so this should not happen).
- If storage is unavailable (private mode, quota), the app keeps working in memory and shows a warning.
- Reset asks for confirmation. No account, no cloud, no Supabase (Stage 02).
- **Integrity (A01-001).** Each quiz result is validated: `correct ≤ total`, `score = round(correct / total × 100)`, total 1–50, known type, known lesson id with exactly 10 questions, ISO timestamp not in the future, mistakes consistent with the wrong answers. Impossible results are rejected; a result with an id already stored is ignored, so repeated submissions cannot inflate progress. Invalid stored results are dropped on load, with a notice ("repaired").
- **Trust.** Local progress is **not trusted evidence of achievement**. Anyone can edit browser storage or craft a file. Future server-side XP, streaks or certificates must be computed from server-verified events, never from imported or local progress.

### Version 2: durable lesson evidence (A01-007)

`lessonEvidence: Record<lessonId, { source: "quiz", quizId, score, completedAt } | { source: "migrated_v1" }>`. The first passing attempt of a lesson is kept here and never trimmed, so the 100-result cap on `quizResults` cannot invalidate a completion, and every exported file can be imported again. `completedLessons` always equals the set of lessons with evidence. A version-1 document is upgraded on load and on import; a completion whose passing result had already been trimmed becomes `migrated_v1`.

Quiz attempts carry a random event id (`quiz:<uuid>`): repeating the dispatch of one attempt changes nothing, and a new attempt always counts.

### Timestamps (A01-008)

`checkTimestamp()` is the single rule: ISO 8601 with offset, not before 2026-01-01, not later than now + 5 minutes (permitted clock skew between devices). The same rule is applied on local load, import, replace and, on the server, by `record_learning_event`.

### Export and import (A01-004)

`src/modules/devanagari/progress-transfer.ts` and `ProgressBackup` on the progress page.

```json
{ "format": "sanskrit-guru-progress", "formatVersion": 2, "exportedAt": "<ISO>", "progress": { "version": 2, … } }
```

Files with `formatVersion: 1` (Stage 01.1) are still accepted and upgraded.

- Export downloads `sanskrit-guru-progress-YYYY-MM-DD.json` (Blob, no network).
- Import reads a local file (max 512 KB) and validates it strictly: format name, format version, the progress schema (no unknown keys, unique ids, known symbols and lessons, every completed lesson backed by a passing result) and no future dates. Errors: `too_large`, `not_json`, `wrong_format`, `unsupported_version`, `invalid_progress`, `future_timestamp`.
- A valid file is shown as a preview (current vs file) with a warning. Progress is replaced only after "Replace my progress"; "Cancel" changes nothing.

## Writing studio (D01.4)

- Canvas with Pointer Events: **touch, mouse and stylus** (pen pressure changes line width), with `touch-action: none` so drawing does not scroll the page.
- **Undo, Redo, Clear, Replay** (replays the user's own strokes; instant under reduced motion), a tracing-guide toggle, and Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z.
- **Guide:** the letter as rendered by the font, faint, behind the canvas. It is labelled as an **illustrative tracing guide, not an authoritative stroke order**.
- **No handwriting assessment.** "I practised this letter" only counts practice sessions.

## Content labels (D01.7)

| Label | Meaning | Count now |
| --- | --- | --- |
| Reference-derived | From a public-domain or licensed source, recorded | 0 |
| AI-generated | Drafted by AI, not reviewed | 88 symbols + 17 reference words |
| Developer test fixture | Synthetic test strings | 7 |
| Reviewed by a linguist | Human-verified | 0 |

There is a banner on every page, a badge on symbol and lesson pages, and an explanation page at `/content`. The database publication safeguards from Stage 00.1 are unchanged: the Academy does not use the database yet.

## Accessibility and design (D01.2)

- Palette: night navy, charcoal and panel backgrounds, antique gold accents, ivory text. All text pairs pass WCAG AA (`npm run check:contrast`; lowest is gold on panel at 5.7:1).
- Visible gold focus ring, a skip link, `lang="sa-Deva"` / `lang="sa-Latn"` on all Sanskrit text, a real `<table>` with row and column headers for the varga grid, and `aria-pressed` and `aria-live` where state changes.
- Mobile-first: bottom navigation on phones (Alphabet, Lessons, Practice, Write, Progress; Flashcards is linked from Practice), and top navigation from the `md` breakpoint. Tap targets on quiz options are ≥ 44 px (tested).
- One decorative motion: the yantra draws itself once, and is disabled under `prefers-reduced-motion`.
