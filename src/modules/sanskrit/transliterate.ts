/**
 * Deterministic, rule-based transliteration between Unicode Devanagari and IAST.
 *
 * Supported repertoire: classical Sanskrit vowels, consonants, vowel signs,
 * anusvāra, visarga, candrabindu, avagraha, virāma, daṇḍa, Devanagari digits, ॐ.
 *
 * Design rule (audit A-003): the converter never silently forces text it does
 * not understand into a different representation. Unsupported or ambiguous
 * input is passed through unchanged or converted by an explicit, documented
 * convention, and every such case is reported in `issues`. `reversible` is true
 * only when converting the output back yields exactly the (NFC-normalized) input.
 *
 * This module performs script conversion only. It does NOT validate grammar,
 * spelling or pronunciation. See docs/TRANSLITERATION.md.
 */

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

const VIRAMA = "\u094D";
const NUKTA = "\u093C";
const OM = "\u0950";
const ZWNJ = "\u200C";
const ZWJ = "\u200D";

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

/** Non-vowel marks and punctuation. ॐ is handled separately (lossy). */
const MARKS: ReadonlyArray<readonly [string, string]> = [
  ["ं", "ṃ"],
  ["ः", "ḥ"],
  ["ँ", "m̐"],
  ["ऽ", "'"],
  ["॥", "||"],
  ["।", "|"],
];

const DEVANAGARI_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"] as const;

/** Consonants whose IAST + "h" collides with an aspirate digraph (e.g. क्ह → "kh" = ख). */
const ASPIRABLE = new Set(["क", "ग", "च", "ज", "ट", "ड", "त", "द", "प", "ब"]);

/** Characters that carry no script information and are copied unchanged in both directions. */
const NEUTRAL = /^[\s.,;:!?()"\-\u2013\u2014]$/u;

const VEDIC = /^[\u0951-\u0954\u1CD0-\u1CFF\uA8E0-\uA8FF]$/u;

const vowelMap = new Map(VOWELS);
const signMap = new Map(VOWEL_SIGNS);
const consonantMap = new Map(CONSONANTS);
const markMap = new Map(MARKS);

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type TransliterationIssueCode =
  /** Character outside the supported repertoire; copied unchanged. */
  | "unsupported_character"
  /** Vowel sign, virāma or nukta without a base consonant; copied unchanged. */
  | "orphan_sign"
  /** Consonant + nukta (e.g. क़); copied unchanged. */
  | "nukta_not_supported"
  /** Vedic accent / cantillation mark; copied unchanged. */
  | "vedic_mark_not_supported"
  /** C + virāma + ह is written "Ch" in IAST and reads back as the aspirate (क्ह → kh → ख). */
  | "ambiguous_aspirate_cluster"
  /** Consonant + virāma + independent vowel (malformed); reads back as consonant + vowel sign. */
  | "independent_vowel_after_virama"
  /** ॐ is written "oṃ" in IAST, which reads back as ओं. */
  | "om_sign_lossy"
  /** ASCII digits inside Devanagari text read back as Devanagari digits. */
  | "ascii_digit_in_devanagari"
  /** Zero-width joiner/non-joiner removed (presentation only). */
  | "zero_width_removed"
  /** Upper-case IAST was lower-cased; Devanagari has no letter case. */
  | "case_folded"
  /** a + i / a + u hiatus written with a diaeresis (aï, aü) to keep it distinct from ai/au. */
  | "hiatus_diaeresis";

export type IssueSeverity =
  /** Conversion is exact; informational note only. */
  | "info"
  /** Output is valid but converting it back would not reproduce the input exactly. */
  | "lossy"
  /** Input was not understood and was copied unchanged. */
  | "unsupported";

export interface TransliterationIssue {
  code: TransliterationIssueCode;
  severity: IssueSeverity;
  /** UTF-16 index into the NFC-normalized input. */
  index: number;
  /** The input fragment concerned. */
  text: string;
}

export interface TransliterationResult {
  output: string;
  issues: TransliterationIssue[];
  /** True when no issue is "lossy" or "unsupported". */
  reversible: boolean;
}

const SEVERITY: Record<TransliterationIssueCode, IssueSeverity> = {
  unsupported_character: "unsupported",
  orphan_sign: "unsupported",
  nukta_not_supported: "unsupported",
  vedic_mark_not_supported: "unsupported",
  ambiguous_aspirate_cluster: "lossy",
  independent_vowel_after_virama: "lossy",
  om_sign_lossy: "lossy",
  ascii_digit_in_devanagari: "lossy",
  zero_width_removed: "lossy",
  case_folded: "lossy",
  hiatus_diaeresis: "info",
};

function finish(output: string, issues: TransliterationIssue[]): TransliterationResult {
  return { output, issues, reversible: issues.every((i) => i.severity === "info") };
}

// ---------------------------------------------------------------------------
// Devanagari → IAST
// ---------------------------------------------------------------------------

export interface DevanagariToIastOptions {
  /** "ascii" (default): ०-९ → 0-9. "preserve": keep Devanagari digits. */
  digits?: "ascii" | "preserve";
}

export function devanagariToIastDetailed(
  input: string,
  options: DevanagariToIastOptions = {},
): TransliterationResult {
  const digits = options.digits ?? "ascii";
  const text = input.normalize("NFC");
  const chars = Array.from(text);
  const issues: TransliterationIssue[] = [];
  let out = "";
  let pos = 0; // UTF-16 index of chars[i]
  let lastWasShortA = false;

  const issue = (code: TransliterationIssueCode, at: number, fragment: string) =>
    issues.push({ code, severity: SEVERITY[code], index: at, text: fragment });

  for (let i = 0; i < chars.length; pos += chars[i]!.length, i++) {
    const ch = chars[i]!;

    if (ch === ZWJ || ch === ZWNJ) {
      issue("zero_width_removed", pos, ch);
      continue;
    }

    const consonant = consonantMap.get(ch);
    if (consonant !== undefined) {
      const next = chars[i + 1];

      if (next === NUKTA) {
        let raw = ch + NUKTA;
        let j = i + 2;
        const after = chars[j];
        if (after !== undefined && (signMap.has(after) || after === VIRAMA)) {
          raw += after;
          j++;
        }
        out += raw;
        issue("nukta_not_supported", pos, raw);
        for (let k = i; k < j - 1; k++) pos += chars[k]!.length;
        i = j - 1;
        lastWasShortA = false;
        continue;
      }

      out += consonant;
      if (next === VIRAMA) {
        const after = chars[i + 2];
        if (after === "ह" && ASPIRABLE.has(ch)) {
          issue("ambiguous_aspirate_cluster", pos, ch + VIRAMA + after);
        } else if (after !== undefined && vowelMap.has(after)) {
          issue("independent_vowel_after_virama", pos, ch + VIRAMA + after);
        }
        pos += next.length;
        i++;
        lastWasShortA = false;
      } else if (next !== undefined && signMap.has(next)) {
        out += signMap.get(next);
        pos += next.length;
        i++;
        lastWasShortA = false;
      } else {
        out += "a"; // inherent vowel
        lastWasShortA = true;
      }
      continue;
    }

    const vowel = vowelMap.get(ch);
    if (vowel !== undefined) {
      if (lastWasShortA && (ch === "इ" || ch === "उ")) {
        out += ch === "इ" ? "ï" : "ü";
        issue("hiatus_diaeresis", pos, ch);
      } else {
        out += vowel;
      }
      lastWasShortA = ch === "अ";
      continue;
    }
    lastWasShortA = false;

    if (ch === OM) {
      out += "oṃ";
      issue("om_sign_lossy", pos, ch);
      continue;
    }

    const mark = markMap.get(ch);
    if (mark !== undefined) {
      out += mark;
      continue;
    }

    const digit = DEVANAGARI_DIGITS.indexOf(ch as (typeof DEVANAGARI_DIGITS)[number]);
    if (digit >= 0) {
      out += digits === "ascii" ? String(digit) : ch;
      continue;
    }

    if (/^[0-9]$/.test(ch)) {
      out += ch;
      issue("ascii_digit_in_devanagari", pos, ch);
      continue;
    }

    if (NEUTRAL.test(ch)) {
      out += ch;
      continue;
    }

    out += ch;
    if (VEDIC.test(ch)) issue("vedic_mark_not_supported", pos, ch);
    else if (signMap.has(ch) || ch === VIRAMA || ch === NUKTA) issue("orphan_sign", pos, ch);
    else issue("unsupported_character", pos, ch);
  }

  return finish(out, issues);
}

/** Convert Unicode Devanagari text to IAST. See devanagariToIastDetailed for diagnostics. */
export function devanagariToIast(input: string, options?: DevanagariToIastOptions): string {
  return devanagariToIastDetailed(input, options).output;
}

// ---------------------------------------------------------------------------
// IAST → Devanagari
// ---------------------------------------------------------------------------

type Token =
  | { kind: "consonant"; deva: string }
  | { kind: "vowel"; deva: string; sign: string | null }
  | { kind: "other"; deva: string };

type TableEntry = { iast: string; token: Token };

const vowelToken = (iast: string): Token => {
  const deva = VOWELS.find(([, v]) => v === iast)![0];
  const sign = VOWEL_SIGNS.find(([, s]) => s === iast)?.[0] ?? null;
  return { kind: "vowel", deva, sign };
};

const IAST_ENTRIES: TableEntry[] = [
  ...CONSONANTS.map(([deva, iast]): TableEntry => ({ iast, token: { kind: "consonant", deva } })),
  ...VOWELS.map(([, iast]): TableEntry => ({ iast, token: vowelToken(iast) })),
  // Diaeresis marks hiatus (aï = a + i, not ai). Same vowel, written explicitly.
  { iast: "\u00EF", token: vowelToken("i") },
  { iast: "\u00FC", token: vowelToken("u") },
  // ISO 15919 alternatives for vocalic r/l (NFC keeps ring-below as a combining mark).
  { iast: "r\u0325\u0304", token: vowelToken("ṝ") },
  { iast: "r\u0325", token: vowelToken("ṛ") },
  { iast: "l\u0325\u0304", token: vowelToken("ḹ") },
  { iast: "l\u0325", token: vowelToken("ḷ") },
  { iast: "ṃ", token: { kind: "other", deva: "ं" } },
  { iast: "ṁ", token: { kind: "other", deva: "ं" } }, // common alternative for anusvāra
  { iast: "ḥ", token: { kind: "other", deva: "ः" } },
  { iast: "m\u0310", token: { kind: "other", deva: "ँ" } },
  { iast: "'", token: { kind: "other", deva: "ऽ" } },
  { iast: "\u2019", token: { kind: "other", deva: "ऽ" } }, // typographic apostrophe
  { iast: "||", token: { kind: "other", deva: "॥" } },
  { iast: "|", token: { kind: "other", deva: "।" } },
];

// Longest match first so that "kh" wins over "k", "ai" over "a", etc.
const IAST_TABLE: readonly TableEntry[] = [...IAST_ENTRIES].sort(
  (a, b) => b.iast.length - a.iast.length,
);

export interface IastToDevanagariOptions {
  /** "devanagari" (default): 0-9 → ०-९. "ascii": keep ASCII digits. */
  digits?: "devanagari" | "ascii";
}

/**
 * Convert IAST to Unicode Devanagari. Input is NFC-normalized and lower-cased.
 * Conventions: "kh", "gh", … are always aspirates; "ai"/"au" are always
 * diphthongs (write "aï"/"aü" for hiatus); "oṃ" becomes ओं (never ॐ).
 */
export function iastToDevanagariDetailed(
  input: string,
  options: IastToDevanagariOptions = {},
): TransliterationResult {
  const digits = options.digits ?? "devanagari";
  const normalized = input.normalize("NFC");
  const text = normalized.toLowerCase();
  const issues: TransliterationIssue[] = [];
  if (text !== normalized) {
    issues.push({ code: "case_folded", severity: SEVERITY.case_folded, index: 0, text: normalized });
  }

  let out = "";
  let pendingConsonant = false;
  let i = 0;
  const flushVirama = () => {
    if (pendingConsonant) out += VIRAMA;
    pendingConsonant = false;
  };

  while (i < text.length) {
    const match = IAST_TABLE.find((entry) => text.startsWith(entry.iast, i));

    if (!match) {
      const cp = String.fromCodePoint(text.codePointAt(i)!);
      flushVirama();
      if (/^[0-9]$/.test(cp)) {
        out += digits === "devanagari" ? DEVANAGARI_DIGITS[Number(cp)] : cp;
      } else {
        out += cp;
        if (!NEUTRAL.test(cp)) {
          issues.push({ code: "unsupported_character", severity: "unsupported", index: i, text: cp });
        }
      }
      i += cp.length;
      continue;
    }

    const { token } = match;
    if (token.kind === "consonant") {
      flushVirama();
      out += token.deva;
      pendingConsonant = true;
    } else if (token.kind === "vowel") {
      // After a consonant: "a" is inherent (no sign), other vowels attach as mātrā.
      out += pendingConsonant ? (token.sign ?? "") : token.deva;
      pendingConsonant = false;
    } else {
      flushVirama();
      out += token.deva;
    }
    i += match.iast.length;
  }

  flushVirama();
  return finish(out, issues);
}

/** Convert IAST to Unicode Devanagari. See iastToDevanagariDetailed for diagnostics. */
export function iastToDevanagari(input: string, options?: IastToDevanagariOptions): string {
  return iastToDevanagariDetailed(input, options).output;
}
