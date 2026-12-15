# Curriculum

> **Status: design draft (Stage 00, references updated in 00.1).** No lessons have been written yet. This document defines the learning path, the principles and the content rules. All teaching material will be **original** and written for this project.

## Methodological basis

The owner approved the references below (Stage 00.1). They are registered with their license status in `src/modules/content/sources.ts`, and their bibliographic details are still to be confirmed (see LINGUISTIC_VALIDATION.md). The project **does not reproduce text, exercises, examples or structure** from copyrighted works. It takes general pedagogical ideas only.

| Reference | Role | General idea we adopt |
| --- | --- | --- |
| V. A. Kochergina, *Учебник санскрита* | methodology (reference-only) | Systematic phonetics first, then grammar in a strict sequence, with reading of original texts as the goal |
| Thomas Egenes, *Introduction to Sanskrit* | methodology (reference-only) | Gradual introduction of the script alongside grammar, a few letters per lesson, early reading, and transliteration as a scaffold |
| Michael Coulson, *Sanskrit: An Introduction to the Classical Language* | methodology (reference-only) | Orientation towards reading classical prose and verse; attention to compounds and sentence structure |
| A. A. Macdonell, *A Sanskrit Grammar for Students* | grammar reference (public domain) | Concise reference grammar to check our own explanations against |
| W. D. Whitney, *Sanskrit Grammar* | grammar reference (public domain) | Detailed reference for phonology, sandhi and morphology |
| M. Monier-Williams, *A Sanskrit-English Dictionary* | lexical reference (public domain) | Reference for word forms and meanings in vocabulary and the reference dataset |

These one-line characterizations are deliberately general and must be confirmed by the human linguistic reviewer (TBD) before the curriculum is finalized. Public-domain works may be quoted, with documented provenance (source, edition, locator). Copyrighted works may not be quoted.

## Learning path

### Level 0: Foundation (Devanagari and sounds)

*Implemented in Stage 01 as an unreviewed development preview: 13 lessons, see DEVANAGARI_ACADEMY.md.*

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
- **Classical texts** in the library must be public-domain originals. Translations are our own, public-domain, or openly licensed, with documented provenance (`content_sources`, `translation_source_id`, `license`). This follows owner decision 7.
- **Provenance.** Each item carries a provenance record: origin, contributors, sources, license, review and revisions (A-006; see `src/modules/content/provenance.ts` and DATA_MODEL). Only items **verified by a human reviewer** reach learners as authoritative material. Any edit resets verification.
- **AI-generated content** is labelled as unverified until a human reviewer approves it. AI cross-checks may be recorded, but they are never presented as verification (owner decision 4).
- **Pronunciation.** Audio and pronunciation guidance must not be described as verified until there is a validated evaluation method and tests (see OPEN_ISSUES).
- **Scripts.** Devanagari is canonical. IAST is always available. Text is stored in NFC and marked with `lang="sa-Deva"` / `lang="sa-Latn"`.

## Linguistic validation

See [LINGUISTIC_VALIDATION.md](LINGUISTIC_VALIDATION.md). Human reviewer: **TBD**. Until one is appointed, no material is verified.
