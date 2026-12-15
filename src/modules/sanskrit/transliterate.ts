/**
 * Deterministic, rule-based transliteration between Unicode Devanagari and IAST.
 *
 * Scope (Stage 00): classical Sanskrit letters, anusvāra, visarga, candrabindu,
 * avagraha, virāma, daṇḍa, Devanagari digits. Vedic accents and regional
 * letters (e.g. ḻ, nukta forms) are intentionally out of scope and are passed
 * through unchanged. See docs/OPEN_ISSUES.md.
 *
 * This module performs script conversion only. It does NOT validate grammar,
 * spelling or pronunciation.
 */

const VIRAMA = "्";

/** Independent vowels: Devanagari letter → IAST */
const VOWELS: ReadonlyArray<readonly [string, string]> = [
  ["अ", "a"],
  ["आ", "ā"],
  ["इ", "i"],
  ["ई", "ī"],
  ["उ", "u"],
  ["ऊ", "ū"],
  ["ऋ", "ṛ"],
  ["ॠ", "ṝ"],
  ["ऌ", "ḷ"],
  ["ॡ", "ḹ"],
  ["ए", "e"],
  ["ऐ", "ai"],
  ["ओ", "o"],
  ["औ", "au"],
];

/** Dependent vowel signs (mātrā): sign → IAST. Inherent "a" has no sign. */
const VOWEL_SIGNS: ReadonlyArray<readonly [string, string]> = [
  ["ा", "ā"],
  ["ि", "i"],
  ["ी", "ī"],
  ["ु", "u"],
  ["ू", "ū"],
  ["ृ", "ṛ"],
  ["ॄ", "ṝ"],
  ["ॢ", "ḷ"],
  ["ॣ", "ḹ"],
  ["े", "e"],
  ["ै", "ai"],
  ["ो", "o"],
  ["ौ", "au"],
];

/** Consonants (without inherent vowel): Devanagari → IAST */
const CONSONANTS: ReadonlyArray<readonly [string, string]> = [
  ["क", "k"],
  ["ख", "kh"],
  ["ग", "g"],
  ["घ", "gh"],
  ["ङ", "ṅ"],
  ["च", "c"],
  ["छ", "ch"],
  ["ज", "j"],
  ["झ", "jh"],
  ["ञ", "ñ"],
  ["ट", "ṭ"],
  ["ठ", "ṭh"],
  ["ड", "ḍ"],
  ["ढ", "ḍh"],
  ["ण", "ṇ"],
  ["त", "t"],
  ["थ", "th"],
  ["द", "d"],
  ["ध", "dh"],
  ["न", "n"],
  ["प", "p"],
  ["फ", "ph"],
  ["ब", "b"],
  ["भ", "bh"],
  ["म", "m"],
  ["य", "y"],
  ["र", "r"],
  ["ल", "l"],
  ["व", "v"],
  ["श", "ś"],
  ["ष", "ṣ"],
  ["स", "s"],
  ["ह", "h"],
];

const MARKS: ReadonlyArray<readonly [string, string]> = [
  ["ं", "ṃ"],
  ["ः", "ḥ"],
  ["ँ", "m̐"],
  ["ऽ", "'"],
  ["।", "|"],
  ["॥", "||"],
  ["ॐ", "oṃ"],
];

const DIGITS: ReadonlyArray<readonly [string, string]> = [
  ["०", "0"],
  ["१", "1"],
  ["२", "2"],
  ["३", "3"],
  ["४", "4"],
  ["५", "5"],
  ["६", "6"],
  ["७", "7"],
  ["८", "8"],
  ["९", "9"],
];

const vowelMap = new Map(VOWELS);
const signMap = new Map(VOWEL_SIGNS);
const consonantMap = new Map(CONSONANTS);
const markMap = new Map([...MARKS, ...DIGITS]);

/** Convert Unicode Devanagari text to IAST. Unknown characters pass through. */
export function devanagariToIast(input: string): string {
  const text = input.normalize("NFC");
  let out = "";
  const chars = Array.from(text);

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    const consonant = consonantMap.get(ch);

    if (consonant !== undefined) {
      out += consonant;
      const next = chars[i + 1];
      if (next === VIRAMA) {
        i++; // dead consonant: no vowel
      } else if (next !== undefined && signMap.has(next)) {
        out += signMap.get(next);
        i++;
      } else {
        out += "a"; // inherent vowel
      }
      continue;
    }

    const mapped = vowelMap.get(ch) ?? markMap.get(ch);
    out += mapped ?? ch;
  }

  return out;
}

// ---------------------------------------------------------------------------
// IAST → Devanagari
// ---------------------------------------------------------------------------

type Token =
  | { kind: "consonant"; deva: string }
  | { kind: "vowel"; deva: string; sign: string | null }
  | { kind: "other"; deva: string };

const IAST_VOWELS = VOWELS.map(([deva, iast]) => {
  const sign = VOWEL_SIGNS.find(([, s]) => s === iast)?.[0] ?? null;
  return { iast, deva, sign };
});

type TableEntry = { iast: string; token: Token };

const IAST_ENTRIES: TableEntry[] = [
  ...CONSONANTS.map(([deva, iast]): TableEntry => ({
    iast,
    token: { kind: "consonant", deva },
  })),
  ...IAST_VOWELS.map(({ iast, deva, sign }): TableEntry => ({
    iast,
    token: { kind: "vowel", deva, sign },
  })),
  { iast: "ṃ", token: { kind: "other", deva: "ं" } },
  { iast: "ṁ", token: { kind: "other", deva: "ं" } }, // common alternative
  { iast: "ḥ", token: { kind: "other", deva: "ः" } },
  { iast: "m̐", token: { kind: "other", deva: "ँ" } },
  { iast: "'", token: { kind: "other", deva: "ऽ" } },
  { iast: "||", token: { kind: "other", deva: "॥" } },
  { iast: "|", token: { kind: "other", deva: "।" } },
];

// Longest match first so that "kh" wins over "k", "ai" over "a", etc.
const IAST_TABLE: readonly TableEntry[] = IAST_ENTRIES.sort(
  (a, b) => b.iast.length - a.iast.length,
);

/**
 * Convert IAST to Unicode Devanagari. Input is lower-cased and NFC-normalized.
 * Latin characters that are not part of IAST pass through unchanged.
 */
export function iastToDevanagari(input: string): string {
  const text = input.normalize("NFC").toLowerCase();
  let out = "";
  let pendingConsonant = false;
  let i = 0;

  while (i < text.length) {
    const match = IAST_TABLE.find((entry) => text.startsWith(entry.iast, i));

    if (!match) {
      if (pendingConsonant) out += VIRAMA;
      pendingConsonant = false;
      out += text[i];
      i++;
      continue;
    }

    const { token } = match;
    if (token.kind === "consonant") {
      if (pendingConsonant) out += VIRAMA;
      out += token.deva;
      pendingConsonant = true;
    } else if (token.kind === "vowel") {
      if (pendingConsonant) {
        // "a" is inherent: no sign. Other vowels attach as mātrā.
        out += token.sign ?? "";
      } else {
        out += token.deva;
      }
      pendingConsonant = false;
    } else {
      if (pendingConsonant) out += VIRAMA;
      out += token.deva;
      pendingConsonant = false;
    }
    i += match.iast.length;
  }

  if (pendingConsonant) out += VIRAMA;
  return out;
}
