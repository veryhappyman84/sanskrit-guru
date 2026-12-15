import type { MaterialProvenance } from "@/modules/content/provenance";

export interface Localized {
  en: string;
  ru: string;
}

export type SymbolCategory = "vowel" | "consonant" | "vowel_sign" | "special" | "digit" | "conjunct";

/** Traditional places of articulation (sthāna). */
export type Place =
  | "velar" // kaṇṭhya
  | "palatal" // tālavya
  | "retroflex" // mūrdhanya
  | "dental" // dantya
  | "labial" // oṣṭhya
  | "velar_palatal" // kaṇṭhatālavya (e, ai)
  | "velar_labial" // kaṇṭhoṣṭhya (o, au)
  | "dental_labial" // dantoṣṭhya (v)
  | "glottal"; // h — traditionally grouped with kaṇṭhya

/** Consonant classes in the traditional order of the alphabet. */
export type ConsonantGroup =
  | "velar"
  | "palatal"
  | "retroflex"
  | "dental"
  | "labial"
  | "semivowel" // antaḥstha
  | "sibilant"; // ūṣman (incl. h)

export type Manner =
  | "voiceless_unaspirated"
  | "voiceless_aspirated"
  | "voiced_unaspirated"
  | "voiced_aspirated"
  | "nasal"
  | "semivowel"
  | "sibilant"
  | "voiced_fricative";

export type MatraPosition = "right" | "left" | "below" | "above" | "right_above";

interface BaseSymbol {
  /** Stable identifier, used in URLs and progress storage. Never renamed. */
  id: string;
  category: SymbolCategory;
  /** Display form (vowel signs are shown on a dotted circle ◌). */
  display: string;
  /** The Unicode character(s) without the dotted-circle placeholder. */
  text: string;
  /** IAST of the symbol in isolation (consonants with inherent "a"). */
  iast: string;
  /** Unicode code points of `text`, e.g. ["U+0915"]. */
  codepoints: string[];
  name: Localized;
  explanation: Localized;
  /** Articulatory description. Never a claim of verified pronunciation. */
  pronunciation: Localized;
  provenance: MaterialProvenance;
}

export interface VowelSymbol extends BaseSymbol {
  category: "vowel";
  length: "short" | "long" | "diphthong";
  place: Place;
  frequency: "common" | "rare";
  /** Id of the matching vowel sign, if any ("a" has none). */
  matraId: string | null;
}

export interface ConsonantSymbol extends BaseSymbol {
  category: "consonant";
  group: ConsonantGroup;
  place: Place;
  manner: Manner;
  /** IAST without the inherent vowel, e.g. "k". */
  root: string;
}

export interface VowelSignSymbol extends BaseSymbol {
  category: "vowel_sign";
  vowelId: string;
  position: MatraPosition;
}

export interface SpecialSymbol extends BaseSymbol {
  category: "special";
  role: "anusvara" | "visarga" | "candrabindu" | "virama" | "avagraha" | "om";
}

export interface DigitSymbol extends BaseSymbol {
  category: "digit";
  value: number;
}

export interface ConjunctSymbol extends BaseSymbol {
  category: "conjunct";
  /** Consonant ids in order. */
  components: string[];
}

export type DevanagariSymbol =
  | VowelSymbol
  | ConsonantSymbol
  | VowelSignSymbol
  | SpecialSymbol
  | DigitSymbol
  | ConjunctSymbol;
