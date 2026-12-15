# Fonts

All fonts are **self-hosted**: they are bundled from npm packages and served from the app's own origin. No requests go to Google Fonts or any other CDN (checked by an E2E test that records every network request).

| Font | npm package (pinned) | License | Used for | Subsets loaded | Weights |
| --- | --- | --- | --- | --- | --- |
| Noto Sans Devanagari | `@fontsource/noto-sans-devanagari` 5.3.2 | SIL Open Font License 1.1 | All Devanagari text | `devanagari` | 400, 600 |
| Noto Sans | `@fontsource/noto-sans` 5.3.1 | SIL Open Font License 1.1 | Latin UI text, **IAST**, Cyrillic (Russian UI) | `latin`, `latin-ext`, `cyrillic` | 400, 600 |

License files are shipped inside the packages (`node_modules/@fontsource/*/LICENSE`). OFL 1.1 allows bundling and redistribution with software, provided the fonts are not sold on their own and reserved font names are not used for modified versions. The project does not modify the fonts.

Imports: `src/app/[locale]/layout.tsx`. Font stacks: `src/app/globals.css` (`--font-deva`, `--font-iast`, `--font-sans`).

## Why two fonts (deviation from the approved scope)

The owner approved **Noto Sans Devanagari**. A glyph-coverage check (`npm run check:fonts`) showed that its `latin-ext` subset **does not contain** the IAST letters with a dot below or above: ṛ ṝ ḷ ḹ ṃ ḥ ṅ ṭ ḍ ṇ ṣ. The package's CSS still declares that Unicode range. Browsers would therefore draw these letters with whatever system font happens to be installed, mixed with Noto letters, and Cyrillic would come from a system font too.

To meet the requirement "IAST must display correctly", Noto Sans (same Noto project, same license) was added **only** for Latin, Latin Extended and Cyrillic. Devanagari still comes exclusively from Noto Sans Devanagari: only its `devanagari` subset is loaded, and Noto Sans's own Devanagari subset is not loaded. This is recorded as OPEN_ISSUES D-16 for owner approval.

## Coverage check (actual output, local run)

```
Devanagari (Noto Sans Devanagari): 80/80 OK
IAST (Noto Sans): 58/58 OK
Cyrillic (Noto Sans): 66/66 OK
IAST combining marks, input alternatives only: 0/2 not covered (system fallback) -> U+0310 COMBINING CANDRABINDU, U+0325 COMBINING RING BELOW
font files checked: 17
```

- U+0310 (candrabindu in IAST, `m̐`) and U+0325 (ISO 15919 `r̥`, accepted on input only) are not in either font. `m̐` appears on the candrabindu page and falls back to a system font for that mark.
- The check runs in CI (`quality` job).

## Rendering checks

- **Vowels, consonants, vowel signs, special signs, digits, conjuncts:** every one of the 88 symbols is rendered on the alphabet page and on its own page. Screenshots for desktop and mobile in both languages are in `docs/screenshots/stage-01/`.
- **Conjunct shapes depend on the font.** Noto Sans Devanagari renders the 12 introductory conjuncts as ligatures (for example क्ष, ज्ञ, द्ध). The symbol pages say that the shape depends on the font.
- **Font loading:** an E2E test checks that `document.fonts` reports both families as loaded and that `क` and `ṛṃḥṅ` are available in them.
- **Not checked:** rendering on real iOS/Android devices and in Safari/Firefox (CI runs Chromium only).
