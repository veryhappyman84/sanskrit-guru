/** Script helpers: detection and normalization for Devanagari and IAST. */

export type ScriptId = "devanagari" | "iast";

export const SCRIPTS: readonly ScriptId[] = ["devanagari", "iast"] as const;

/** Unicode Devanagari block U+0900–U+097F. */
const DEVANAGARI_RE = /[\u0900-\u097F]/u;

/** Characters allowed in IAST besides basic Latin letters. */
// Includes diaeresis (ï, ü) for hiatus, combining candrabindu (U+0310) and ISO 15919 ring below (U+0325).
const IAST_DIACRITICS = "āīūṛṝḷḹṅñṭḍṇśṣṃṁḥïü\u0310\u0325\u0304’";
const IAST_RE = new RegExp(
  `^[a-z${IAST_DIACRITICS}\\s'|.,;:!?\\-0-9()"]*$`,
  "u",
);

export function isScriptId(value: unknown): value is ScriptId {
  return value === "devanagari" || value === "iast";
}

export function containsDevanagari(text: string): boolean {
  return DEVANAGARI_RE.test(text);
}

/**
 * True when the string only uses characters valid in lower-case IAST.
 * This is a character-set check, not a linguistic validation.
 */
export function isIastCharset(text: string): boolean {
  return IAST_RE.test(text.normalize("NFC").toLowerCase());
}

/** NFC normalization keeps precomposed IAST letters (e.g. "ā") stable for storage and comparison. */
export function normalizeSanskrit(text: string): string {
  return text.normalize("NFC").trim();
}
