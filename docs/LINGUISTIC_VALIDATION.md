# Linguistic Validation

> **Status:** human linguistic reviewer **TBD** (owner decision). As a result, **no material in this repository is linguistically verified.** Nothing may be described as verified until a named human reviewer has approved it.

## Review states

| State | Meaning |
| --- | --- |
| `unverified` | Default for everything, including all AI output and all developer work |
| `in_review` | A reviewer is checking it |
| `verified` | A **human** reviewer who is not an author or last editor approved this exact revision |
| `rejected` | A human reviewer rejected it. It must not be shown to learners. |

Enforced in TypeScript (`materialProvenanceSchema`) and in SQL (CHECK constraints + `review_guard` trigger, see DATA_MODEL.md).

## AI cross-validation (owner decision 4)

AI models may cross-check material, for example by asking a second model whether a transliteration or gloss is plausible. The result is stored as an **AI cross-check** (`aiCrossChecks` in TypeScript, the `ai_cross_checks` table in SQL), separately from the review. An AI cross-check:

- never changes `validation_status`;
- can never fill `reviewer` (the schema requires `kind: "human"`);
- must never be described to learners or in reports as "verified".

## Reference dataset

File: `src/modules/sanskrit/reference/entries.json`. Loader, schema and grouping: `dataset.ts`. The dataset is validated on every test run and build.

| Bucket | Origin | What it is | Count (Stage 00.1) |
| --- | --- | --- | --- |
| Developer fixtures | `developer_fixture` | Synthetic strings that exercise one conversion rule (e.g. `क्त` → `kta`). They make no claim about the Sanskrit language. | 7 |
| AI-generated (unreviewed) | `ai_generated` | Real Sanskrit word forms with their IAST spelling, produced by the AI coding agent from its training knowledge. | 17 |
| Human-reviewed | any, with `review.status = verified` by a human | Entries a named reviewer approved | **0** |

Important honesty notes:

- In this project the "developer" is an AI coding agent. Fixtures are therefore machine-written too. The difference between the first two buckets is **purpose** (rule test vs. language claim), not human vs. machine authorship.
- AI-generated entries cite the Monier-Williams dictionary as the reference to check against, with `checkedAgainstSource: false`. Nobody has compared them with the dictionary yet.
- Every entry is used as a regression test (`transliterate.test.ts`): Devanagari → IAST → Devanagari must round-trip exactly. Passing that test shows the **converter** is consistent with the dataset. It does **not** show the dataset is linguistically correct.

## Documented sources

Registry: `src/modules/content/sources.ts`. These are the owner-approved methodological and lexical references:

| Id | Work | Use | License status |
| --- | --- | --- | --- |
| `kochergina-uchebnik` | V. A. Kochergina, *Учебник санскрита* | methodology | reference-only (in copyright) |
| `egenes-introduction` | Thomas Egenes, *Introduction to Sanskrit* | methodology | reference-only (in copyright) |
| `coulson-sanskrit` | Michael Coulson, *Sanskrit: An Introduction to the Classical Language* | methodology | reference-only (in copyright) |
| `macdonell-grammar-students` | A. A. Macdonell, *A Sanskrit Grammar for Students* | grammar reference | public domain (edition to confirm) |
| `whitney-sanskrit-grammar` | W. D. Whitney, *Sanskrit Grammar* | grammar reference | public domain (edition to confirm) |
| `monier-williams-dictionary` | M. Monier-Williams, *A Sanskrit-English Dictionary* | lexical reference | public domain (digitized editions may have own terms) |

Edition, publisher and year are left **empty** (`null`) on purpose, and `bibliographyConfirmed` is `false` for all entries. They must be filled from a physical or scanned copy, not from memory.

## Path to "verified" (future stages)

1. The owner appoints a human reviewer and creates a `reviewer` profile (server-side role assignment).
2. The reviewer checks entries against the cited sources and sets `checkedAgainstSource: true` with a locator (page or entry).
3. The reviewer verifies them. The database records the reviewer's identity, the timestamp and the revision.
4. Any later change creates a new revision and resets the status to `unverified` automatically.
