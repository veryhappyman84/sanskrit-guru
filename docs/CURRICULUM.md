# Curriculum

> **Status: design draft (Stage 00).** No lessons have been written yet. This document defines the learning path, the principles and the content rules. All teaching material will be **original** and written for this project.

## Methodological basis

The progression is informed by established Sanskrit teaching traditions named by the project owner. The project **does not reproduce their text, exercises, examples or structure**. It takes general pedagogical ideas only.

| Source (by name only) | General idea we adopt |
| --- | --- |
| V. A. Kochergina, Russian-language Sanskrit textbook tradition | Systematic phonetics first, then grammar in a strict sequence, with reading of original texts as the goal. |
| Thomas Egenes, *Introduction to Sanskrit* | Gradual introduction of the script alongside grammar, a few new letters per lesson, early reading, and transliteration as a scaffold. |
| Matveev | Named by the owner as a reference. The specific methodological features to adopt **still need to be confirmed by a qualified reviewer** (see OPEN_ISSUES). |

These descriptions are deliberately general. A qualified Sanskrit teacher must confirm them before the curriculum is finalized.

## Learning path

### Level 0: Foundation (Devanagari and sounds)
1. Sanskrit sound system: places of articulation (velar, palatal, retroflex, dental, labial). Short and long vowels.
2. Vowels (independent forms) and their IAST equivalents.
3. Consonants grouped by place and manner (varga order). The inherent vowel *a*.
4. Vowel signs (mātrā) and how they attach.
5. Anusvāra, visarga, candrabindu, avagraha, virāma.
6. Conjunct consonants (common ligatures first, systematic patterns later).
7. Reading drills: syllables → words → short phrases. Devanagari ⇄ IAST.
8. Numerals and punctuation (daṇḍa).

### Level 1: Beginner (nouns, verbs, simple sentences)
- Present-tense active verbs (thematic classes first), personal endings.
- *a*-stem nouns: cases and their functions.
- Basic word order and simple sentences.
- Introduction to external sandhi (the most frequent rules).
- Core vocabulary with spaced review.

### Level 2: Intermediate
- Other nominal stems (*ā, i, u, ṛ*, consonant stems), pronouns, adjectives.
- Past forms (imperfect), participles, absolutive, infinitive.
- Middle voice, passive.
- Compounds (samāsa): main types.
- Internal sandhi patterns relevant to reading.

### Level 3: Advanced → classical reading
- Remaining tenses and moods, secondary conjugations.
- Meter basics for verse reading (anuṣṭubh first).
- Guided reading of public-domain classical passages with word-by-word analysis.
- Independent reading with dictionary skills.

## Lesson structure (target)

1. Goal of the lesson (one sentence).
2. Explanation (short, with examples in Devanagari **and** IAST).
3. Guided practice (recognition → production).
4. Reading or listening task.
5. Review items fed into spaced repetition.

## Content rules

- **Originality.** Every explanation, example and exercise is written for this project. No copying from textbooks, even paraphrased lesson by lesson.
- **Classical texts** in the library must be public-domain originals. Translations are our own or have a verified open license (recorded in `texts.license_note`).
- **Provenance.** Each item carries `source` (`curated` | `ai_generated`) and `validation_status`. Only `verified` items reach learners as authoritative material (enforced in code and in the database, see DATA_MODEL).
- **AI-generated content** (exercises, explanations) is labelled as unverified until a reviewer approves it. AI may draft content, but humans verify it.
- **Pronunciation.** Audio and pronunciation guidance must not be described as verified until there is a validated evaluation method and tests (see OPEN_ISSUES).
- **Scripts.** Devanagari is canonical. IAST is always available. Text is stored in NFC and marked with `lang="sa-Deva"` / `lang="sa-Latn"`.

## Linguistic validation (planned, Stage 05)

- A reviewer role (already in the DB design) approves or rejects items.
- Automated checks: script validity, round-trip transliteration, glossary consistency. These checks support reviewers. They do not replace them.
- A QA dataset of reviewed examples to regression-test AI prompts.
