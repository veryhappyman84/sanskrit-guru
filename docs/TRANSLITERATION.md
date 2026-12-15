# Transliteration: Devanagari ⇄ IAST

Implementation: `src/modules/sanskrit/transliterate.ts`. Tests: `transliterate.test.ts`.

## API

```ts
devanagariToIast(text, { digits?: "ascii" | "preserve" }): string
iastToDevanagari(text, { digits?: "devanagari" | "ascii" }): string

devanagariToIastDetailed(text, opts): { output, issues, reversible }
iastToDevanagariDetailed(text, opts): { output, issues, reversible }
```

Each issue has a `code`, a `severity` (`info` | `lossy` | `unsupported`), an `index` (UTF-16 offset into the NFC-normalized input) and the `text` fragment it concerns. `reversible` is `true` only when no issue is `lossy` or `unsupported`. In that case converting the output back reproduces the NFC input exactly. A property test checks this on 3,000 generated strings.

**Principle (audit A-003):** the converter never silently forces text it does not understand into another representation. Unsupported input is copied unchanged and reported. Ambiguous input is converted by an explicit convention and reported.

## Normalization

- Both directions first apply Unicode **NFC**.
- In IAST, decomposed letters (e.g. `a` + U+0304) become precomposed (`ā`). The alternatives `ṁ` (anusvāra) and ISO 15919 `r̥ r̥̄ l̥ l̥̄` are accepted on input.
- In Devanagari, NFC **decomposes** the precomposed nukta letters U+0958–U+095F (Unicode composition exclusions) into consonant + nukta. Nukta letters are outside the classical repertoire and are reported as `nukta_not_supported`.
- IAST input is lower-cased, because Devanagari has no case. If the input had capitals, this is reported as `case_folded` (lossy).

## Conventions and lossy cases

| Case | Behaviour | Issue | Severity |
| --- | --- | --- | --- |
| Digits ०–९ | → `0–9` by default; `iastToDevanagari` turns `0–9` back into ०–९. Options exist for both directions. | — | — |
| ASCII digits inside Devanagari | Kept as ASCII. On the way back they become Devanagari digits. | `ascii_digit_in_devanagari` | lossy |
| ॐ (U+0950) | → `oṃ`. IAST `oṃ` always becomes **ओं**, never ॐ: the converter does not guess the ligature. | `om_sign_lossy` | lossy |
| ओं (spelled out) | ⇄ `oṃ` | — | — |
| a + i / a + u hiatus (e.g. प्रउग) | Written with a diaeresis: `praüga`, `aï`. Plain `ai`/`au` in IAST always means the diphthongs ऐ/औ. | `hiatus_diaeresis` | info |
| C + virāma + ह for C ∈ {k g c j ṭ ḍ t d p b} (e.g. वाक्हरि) | Written `kh`, `gh`, …, which IAST reads as the aspirate (ख, घ, …). Standard IAST has no way to tell them apart. | `ambiguous_aspirate_cluster` | lossy |
| Consonant + virāma + independent vowel (malformed) | Converted, but reads back as a vowel sign | `independent_vowel_after_virama` | lossy |
| ZWJ / ZWNJ | Removed (they affect presentation only) | `zero_width_removed` | lossy |
| Nukta letters | Copied unchanged | `nukta_not_supported` | unsupported |
| Vedic accents (U+0951–0954, U+1CD0–1CFF, U+A8E0–A8FF) | Copied unchanged | `vedic_mark_not_supported` | unsupported |
| Vowel sign, virāma or nukta without a consonant | Copied unchanged | `orphan_sign` | unsupported |
| Any other character (Latin in Devanagari input, non-IAST letters such as `x`, `q`, `f` in IAST input) | Copied unchanged | `unsupported_character` | unsupported |
| Whitespace and `. , ; : ! ? ( ) " - – —` | Copied unchanged | — | — |
| Apostrophe `'` or `’` in IAST | Always avagraha ऽ | — | — |

## Not in scope (yet)

Vedic accentuation, nukta letters and ḻ / ळ. There are no other schemes (Harvard-Kyoto, SLP1, ISO 15919 output) and no other scripts. Transliteration is **script conversion only**. It does not check spelling, sandhi or pronunciation.
