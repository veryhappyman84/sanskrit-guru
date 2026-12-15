/**
 * Devanagari Academy dataset (Stage 01, D01.1).
 *
 * The symbol inventory (letters and Unicode code points) follows the Unicode
 * Devanagari block; IAST values are checked by tests against the project's
 * deterministic transliterator. All explanatory text (names, explanations,
 * pronunciation descriptions) was written by the AI coding agent and is
 * UNVERIFIED: no human linguist has reviewed it (reviewer TBD). It cites the
 * public-domain grammars of Whitney and Macdonell as the references to check
 * against, but has not been checked against them (checkedAgainstSource=false).
 * No edition, page number or quotation is claimed.
 */
import type { MaterialProvenance } from "@/modules/content/provenance";
import type {
  ConjunctSymbol,
  ConsonantGroup,
  ConsonantSymbol,
  DevanagariSymbol,
  DigitSymbol,
  Localized,
  Manner,
  MatraPosition,
  Place,
  SpecialSymbol,
  VowelSignSymbol,
  VowelSymbol,
} from "./types";

export const DOTTED_CIRCLE = "◌";

const AGENT = "Claude Opus 5.5 (AI coding agent)";
const CREATED = "2026-12-15T00:00:00Z";

/** Provenance shared by all Stage 01 explanatory content. */
export const ALPHABET_PROVENANCE: MaterialProvenance = {
  origin: "ai_generated",
  contributors: [{ name: AGENT, kind: "ai", role: "author" }],
  sources: [
    { sourceId: "whitney-sanskrit-grammar", checkedAgainstSource: false },
    { sourceId: "macdonell-grammar-students", checkedAgainstSource: false },
  ],
  license: { id: "unspecified", note: "Explanations drafted by an AI agent for the Stage 01 development preview." },
  review: { status: "unverified" },
  aiCrossChecks: [],
  revisions: [{ revision: 1, at: CREATED, by: AGENT, summary: "initial Stage 01 dataset" }],
};

const codepoints = (s: string) =>
  Array.from(s).map((c) => "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"));

const L = (en: string, ru: string): Localized => ({ en, ru });

// ---------------------------------------------------------------------------
// Vocabulary for descriptions
// ---------------------------------------------------------------------------
export const PLACE_LABEL: Record<Place, Localized> = {
  velar: L("velar (kaṇṭhya)", "заднеязычный (kaṇṭhya)"),
  palatal: L("palatal (tālavya)", "палатальный (tālavya)"),
  retroflex: L("retroflex (mūrdhanya)", "ретрофлексный (mūrdhanya)"),
  dental: L("dental (dantya)", "зубной (dantya)"),
  labial: L("labial (oṣṭhya)", "губной (oṣṭhya)"),
  velar_palatal: L("velar-palatal (kaṇṭhatālavya)", "заднеязычно-палатальный (kaṇṭhatālavya)"),
  velar_labial: L("velar-labial (kaṇṭhoṣṭhya)", "заднеязычно-губной (kaṇṭhoṣṭhya)"),
  dental_labial: L("labio-dental (dantoṣṭhya)", "губно-зубной (dantoṣṭhya)"),
  glottal: L("glottal (traditionally counted as kaṇṭhya)", "гортанный (традиционно относят к kaṇṭhya)"),
};

const PLACE_NOTE: Record<Place, Localized> = {
  velar: L("the back of the tongue touches the soft palate", "спинка языка касается мягкого нёба"),
  palatal: L("the middle of the tongue touches the hard palate", "средняя часть языка касается твёрдого нёба"),
  retroflex: L("the tip of the tongue is curled back towards the roof of the mouth", "кончик языка загнут назад к нёбу"),
  dental: L("the tip of the tongue touches the upper teeth", "кончик языка касается верхних зубов"),
  labial: L("the lips close", "губы смыкаются"),
  velar_palatal: L("a blend of the throat and palate positions", "сочетание заднеязычной и палатальной позиций"),
  velar_labial: L("a blend of the throat position with rounded lips", "сочетание заднеязычной позиции с округлением губ"),
  dental_labial: L("the lower lip approaches the upper teeth", "нижняя губа сближается с верхними зубами"),
  glottal: L("the sound is formed in the throat with breathy voice", "звук образуется в гортани, с придыхательным голосом"),
};

export const MANNER_LABEL: Record<Manner, Localized> = {
  voiceless_unaspirated: L("voiceless unaspirated stop", "глухой непридыхательный смычный"),
  voiceless_aspirated: L("voiceless aspirated stop", "глухой придыхательный смычный"),
  voiced_unaspirated: L("voiced unaspirated stop", "звонкий непридыхательный смычный"),
  voiced_aspirated: L("voiced aspirated stop", "звонкий придыхательный смычный"),
  nasal: L("nasal", "носовой"),
  semivowel: L("semivowel (antaḥstha)", "полугласный (antaḥstha)"),
  sibilant: L("sibilant (ūṣman)", "сибилянт (ūṣman)"),
  voiced_fricative: L("voiced fricative (ūṣman)", "звонкий фрикативный (ūṣman)"),
};

const MANNER_NOTE: Record<Manner, Localized> = {
  voiceless_unaspirated: L("without voice and without a puff of breath", "без голоса и без выдоха"),
  voiceless_aspirated: L("without voice, released with an audible puff of breath", "без голоса, с отчётливым выдохом"),
  voiced_unaspirated: L("with voice, without a puff of breath", "с голосом, без выдоха"),
  voiced_aspirated: L("with voice, released with breathy voice", "с голосом и придыхательным размыканием"),
  nasal: L("with air flowing through the nose", "воздух проходит через нос"),
  semivowel: L("with only a slight narrowing, between a consonant and a vowel", "с лёгким сужением, между согласным и гласным"),
  sibilant: L("as a continuous hissing sound", "как непрерывный шипящий или свистящий звук"),
  voiced_fricative: L("as a continuous breathy sound", "как непрерывный придыхательный звук"),
};

export const GROUP_LABEL: Record<ConsonantGroup, Localized> = {
  velar: L("Velars (ka-varga)", "Заднеязычные (ka-varga)"),
  palatal: L("Palatals (ca-varga)", "Палатальные (ca-varga)"),
  retroflex: L("Retroflexes (ṭa-varga)", "Ретрофлексные (ṭa-varga)"),
  dental: L("Dentals (ta-varga)", "Зубные (ta-varga)"),
  labial: L("Labials (pa-varga)", "Губные (pa-varga)"),
  semivowel: L("Semivowels (antaḥstha)", "Полугласные (antaḥstha)"),
  sibilant: L("Sibilants and h (ūṣman)", "Сибилянты и h (ūṣman)"),
};

export const CATEGORY_LABEL: Record<DevanagariSymbol["category"], Localized> = {
  vowel: L("Vowel", "Гласная"),
  consonant: L("Consonant", "Согласная"),
  vowel_sign: L("Vowel sign (mātrā)", "Знак гласной (mātrā)"),
  special: L("Special sign", "Особый знак"),
  digit: L("Digit", "Цифра"),
  conjunct: L("Conjunct consonant", "Лигатура согласных"),
};

const CAVEAT = L(
  "This is a written description of articulation, not a verified pronunciation guide.",
  "Это словесное описание артикуляции, а не проверенное руководство по произношению.",
);

const join = (a: Localized, sep: string, b: Localized): Localized => L(a.en + sep + b.en, a.ru + sep + b.ru);

// ---------------------------------------------------------------------------
// Vowels (14) and vowel signs (13)
// ---------------------------------------------------------------------------
type VowelRow = [id: string, char: string, iast: string, length: VowelSymbol["length"], place: Place, rare: boolean, sign: string | null, pos: MatraPosition | null];

const VOWEL_ROWS: VowelRow[] = [
  ["a", "अ", "a", "short", "velar", false, null, null],
  ["aa", "आ", "ā", "long", "velar", false, "ा", "right"],
  ["i", "इ", "i", "short", "palatal", false, "ि", "left"],
  ["ii", "ई", "ī", "long", "palatal", false, "ी", "right"],
  ["u", "उ", "u", "short", "labial", false, "ु", "below"],
  ["uu", "ऊ", "ū", "long", "labial", false, "ू", "below"],
  ["r", "ऋ", "ṛ", "short", "retroflex", false, "ृ", "below"],
  ["rr", "ॠ", "ṝ", "long", "retroflex", true, "ॄ", "below"],
  ["l", "ऌ", "ḷ", "short", "dental", true, "ॢ", "below"],
  ["ll", "ॡ", "ḹ", "long", "dental", true, "ॣ", "below"],
  ["e", "ए", "e", "long", "velar_palatal", false, "े", "above"],
  ["ai", "ऐ", "ai", "diphthong", "velar_palatal", false, "ै", "above"],
  ["o", "ओ", "o", "long", "velar_labial", false, "ो", "right_above"],
  ["au", "औ", "au", "diphthong", "velar_labial", false, "ौ", "right_above"],
];

const LENGTH_LABEL: Record<VowelSymbol["length"], Localized> = {
  short: L("short vowel", "краткий гласный"),
  long: L("long vowel", "долгий гласный"),
  diphthong: L("diphthong", "дифтонг"),
};

const POSITION_LABEL: Record<MatraPosition, Localized> = {
  right: L("to the right of the consonant", "справа от согласной"),
  left: L("to the left of the consonant (but pronounced after it)", "слева от согласной (но произносится после неё)"),
  below: L("below the consonant", "под согласной"),
  above: L("above the consonant", "над согласной"),
  right_above: L("to the right, with a stroke above", "справа, с чертой сверху"),
};

const VOWEL_EXTRA: Record<string, Localized> = {
  r: L(" It is an r-sound used as a vowel (vocalic r).", " Это звук r в роли гласного (слоговой r)."),
  rr: L(" It is the long vocalic r; rare in texts.", " Это долгий слоговой r; в текстах встречается редко."),
  l: L(" It is an l-sound used as a vowel (vocalic l); rare in texts.", " Это звук l в роли гласного (слоговой l); в текстах редок."),
  ll: L(" It is the long vocalic l; very rare, mainly found in grammatical lists.", " Это долгий слоговой l; очень редок, в основном в грамматических перечнях."),
  e: L(" In Sanskrit e is always long.", " В санскрите e всегда долгий."),
  o: L(" In Sanskrit o is always long.", " В санскрите o всегда долгий."),
};

const vowels: VowelSymbol[] = VOWEL_ROWS.map(([id, char, iast, length, place, rare, sign]) => ({
  id: `v-${id}`,
  category: "vowel",
  display: char,
  text: char,
  iast,
  codepoints: codepoints(char),
  name: L(`${iast} — ${LENGTH_LABEL[length].en}`, `${iast} — ${LENGTH_LABEL[length].ru}`),
  explanation: L(
    `${char} (${iast}) is a ${LENGTH_LABEL[length].en}. It is written as a separate letter at the start of a word or syllable; ` +
      (sign ? `after a consonant it becomes the vowel sign ${DOTTED_CIRCLE}${sign}.` : "after a consonant it is inherent and is not written.") +
      (VOWEL_EXTRA[id]?.en ?? ""),
    `${char} (${iast}) — ${LENGTH_LABEL[length].ru}. Пишется отдельной буквой в начале слова или слога; ` +
      (sign ? `после согласной превращается в знак ${DOTTED_CIRCLE}${sign}.` : "после согласной он присутствует по умолчанию и не пишется.") +
      (VOWEL_EXTRA[id]?.ru ?? ""),
  ),
  pronunciation: join(
    L(`Place: ${PLACE_LABEL[place].en}; ${PLACE_NOTE[place].en}.`, `Место: ${PLACE_LABEL[place].ru}; ${PLACE_NOTE[place].ru}.`),
    " ",
    CAVEAT,
  ),
  provenance: ALPHABET_PROVENANCE,
  length,
  place,
  frequency: rare ? "rare" : "common",
  matraId: sign ? `m-${id}` : null,
}));

const vowelSigns: VowelSignSymbol[] = VOWEL_ROWS.filter((r) => r[6] !== null).map(
  ([id, , iast, length, place, , sign, pos]) => {
    const s = sign!;
    const position = pos!;
    return {
      id: `m-${id}`,
      category: "vowel_sign",
      display: DOTTED_CIRCLE + s,
      text: s,
      iast,
      codepoints: codepoints(s),
      name: L(`vowel sign ${iast}`, `знак гласной ${iast}`),
      explanation: L(
        `Written ${POSITION_LABEL[position].en}: क + ${DOTTED_CIRCLE}${s} = क${s} (k${iast}).`,
        `Пишется ${POSITION_LABEL[position].ru}: क + ${DOTTED_CIRCLE}${s} = क${s} (k${iast}).`,
      ),
      pronunciation: join(
        L(`Same sound as the vowel ${iast} (${LENGTH_LABEL[length].en}, ${PLACE_LABEL[place].en}).`,
          `Тот же звук, что у гласной ${iast} (${LENGTH_LABEL[length].ru}, ${PLACE_LABEL[place].ru}).`),
        " ",
        CAVEAT,
      ),
      provenance: ALPHABET_PROVENANCE,
      vowelId: `v-${id}`,
      position,
    };
  },
);

// ---------------------------------------------------------------------------
// Consonants (33), in traditional order
// ---------------------------------------------------------------------------
type ConsRow = [id: string, char: string, root: string, group: ConsonantGroup, place: Place, manner: Manner];
const STOPS: Manner[] = ["voiceless_unaspirated", "voiceless_aspirated", "voiced_unaspirated", "voiced_aspirated", "nasal"];
const varga = (group: ConsonantGroup, place: Place, rows: Array<[string, string, string]>): ConsRow[] =>
  rows.map(([id, char, root], i) => [id, char, root, group, place, STOPS[i]!]);

const CONSONANT_ROWS: ConsRow[] = [
  ...varga("velar", "velar", [["ka", "क", "k"], ["kha", "ख", "kh"], ["ga", "ग", "g"], ["gha", "घ", "gh"], ["nga", "ङ", "ṅ"]]),
  ...varga("palatal", "palatal", [["ca", "च", "c"], ["cha", "छ", "ch"], ["ja", "ज", "j"], ["jha", "झ", "jh"], ["nya", "ञ", "ñ"]]),
  ...varga("retroflex", "retroflex", [["tta", "ट", "ṭ"], ["ttha", "ठ", "ṭh"], ["dda", "ड", "ḍ"], ["ddha", "ढ", "ḍh"], ["nna", "ण", "ṇ"]]),
  ...varga("dental", "dental", [["ta", "त", "t"], ["tha", "थ", "th"], ["da", "द", "d"], ["dha", "ध", "dh"], ["na", "न", "n"]]),
  ...varga("labial", "labial", [["pa", "प", "p"], ["pha", "फ", "ph"], ["ba", "ब", "b"], ["bha", "भ", "bh"], ["ma", "म", "m"]]),
  ["ya", "य", "y", "semivowel", "palatal", "semivowel"],
  ["ra", "र", "r", "semivowel", "retroflex", "semivowel"],
  ["la", "ल", "l", "semivowel", "dental", "semivowel"],
  ["va", "व", "v", "semivowel", "dental_labial", "semivowel"],
  ["sha", "श", "ś", "sibilant", "palatal", "sibilant"],
  ["ssa", "ष", "ṣ", "sibilant", "retroflex", "sibilant"],
  ["sa", "स", "s", "sibilant", "dental", "sibilant"],
  ["ha", "ह", "h", "sibilant", "glottal", "voiced_fricative"],
];

const consonants: ConsonantSymbol[] = CONSONANT_ROWS.map(([id, char, root, group, place, manner]) => ({
  id: `c-${id}`,
  category: "consonant",
  display: char,
  text: char,
  iast: `${root}a`,
  codepoints: codepoints(char),
  name: L(`${root}a`, `${root}a`),
  explanation: L(
    `${char} (${root}a) is a ${PLACE_LABEL[place].en} ${MANNER_LABEL[manner].en}. On its own it carries the inherent vowel a; a vowel sign or the virāma changes that.`,
    `${char} (${root}a) — ${PLACE_LABEL[place].ru}, ${MANNER_LABEL[manner].ru}. Сама по себе буква содержит гласный a; знак гласной или virāma это меняют.`,
  ),
  pronunciation: join(
    L(`${PLACE_NOTE[place].en[0]!.toUpperCase()}${PLACE_NOTE[place].en.slice(1)}, ${MANNER_NOTE[manner].en}.`,
      `${PLACE_NOTE[place].ru[0]!.toUpperCase()}${PLACE_NOTE[place].ru.slice(1)}, ${MANNER_NOTE[manner].ru}.`),
    " ",
    CAVEAT,
  ),
  provenance: ALPHABET_PROVENANCE,
  group,
  place,
  manner,
  root,
}));

// ---------------------------------------------------------------------------
// Special signs (6)
// ---------------------------------------------------------------------------
const special = (
  role: SpecialSymbol["role"],
  text: string,
  display: string,
  iast: string,
  name: Localized,
  explanation: Localized,
  pronunciation: Localized,
): SpecialSymbol => ({
  id: `s-${role}`,
  category: "special",
  role,
  text,
  display,
  iast,
  codepoints: codepoints(text),
  name,
  explanation,
  pronunciation: join(pronunciation, " ", CAVEAT),
  provenance: ALPHABET_PROVENANCE,
});

const specials: SpecialSymbol[] = [
  special("anusvara", "ं", DOTTED_CIRCLE + "ं", "ṃ", L("anusvāra", "anusvāra"),
    L("A dot above the letter (ṃ). It marks a nasal sound after a vowel: सं = saṃ.", "Точка над буквой (ṃ). Обозначает носовой звук после гласной: सं = saṃ."),
    L("A nasal sound after the vowel; its exact quality depends on the sound that follows.", "Носовой звук после гласной; его точное качество зависит от следующего звука.")),
  special("visarga", "ः", DOTTED_CIRCLE + "ः", "ḥ", L("visarga", "visarga"),
    L("Two dots after the letter (ḥ). It marks a voiceless breath after a vowel: नमः = namaḥ.", "Две точки после буквы (ḥ). Обозначают глухой выдох после гласной: नमः = namaḥ."),
    L("A voiceless h-like breath after the vowel.", "Глухой выдох, похожий на h, после гласной.")),
  special("candrabindu", "ँ", DOTTED_CIRCLE + "ँ", "m̐", L("candrabindu", "candrabindu"),
    L("A crescent with a dot (m̐). It marks nasalisation of the vowel.", "Полумесяц с точкой (m̐). Обозначает назализацию гласной."),
    L("The vowel is pronounced through the nose as well as the mouth.", "Гласная произносится с участием носа.")),
  special("virama", "्", DOTTED_CIRCLE + "्", "", L("virāma", "virāma"),
    L("A stroke below the consonant. It removes the inherent vowel: क् = k.", "Черта под согласной. Убирает присущий гласный: क् = k."),
    L("Not a sound of its own: the consonant is pronounced without a following vowel.", "Отдельного звука нет: согласная произносится без гласной.")),
  special("avagraha", "ऽ", "ऽ", "'", L("avagraha", "avagraha"),
    L("Marks an initial a that disappeared through sound joining (sandhi): सोऽहम् = so'ham.", "Обозначает начальный a, исчезнувший при слиянии звуков (sandhi): सोऽहम् = so'ham."),
    L("Not pronounced.", "Не произносится.")),
  special("om", "ॐ", "ॐ", "oṃ", L("oṃ", "oṃ"),
    L("The syllable oṃ written as one sign. In IAST it is oṃ; converted back it becomes ओं, because IAST does not distinguish the sign.",
      "Слог oṃ, записанный одним знаком. В IAST это oṃ; при обратном переводе получается ओं, так как IAST не различает этот знак."),
    L("Read as o followed by a nasal sound.", "Читается как o с последующим носовым звуком.")),
];

// ---------------------------------------------------------------------------
// Digits (10)
// ---------------------------------------------------------------------------
const DEVA_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"];
const digits: DigitSymbol[] = DEVA_DIGITS.map((char, value) => ({
  id: `d-${value}`,
  category: "digit",
  display: char,
  text: char,
  iast: String(value),
  codepoints: codepoints(char),
  name: L(`digit ${value}`, `цифра ${value}`),
  explanation: L(
    `The Devanagari digit for ${value}. Numbers are written with these digits in the same place-value system as 0–9.`,
    `Цифра ${value} в деванагари. Числа записываются этими цифрами в той же позиционной системе, что и 0–9.`,
  ),
  pronunciation: L("A digit, not a speech sound.", "Цифра, а не звук речи."),
  provenance: ALPHABET_PROVENANCE,
  value,
}));

// ---------------------------------------------------------------------------
// Introductory conjuncts (12)
// ---------------------------------------------------------------------------
type ConjRow = [id: string, text: string, iast: string, components: string[], note: Localized];
const CONJ_ROWS: ConjRow[] = [
  ["ksa", "क्ष", "kṣa", ["c-ka", "c-ssa"], L("k + ṣ, written as a special ligature.", "k + ṣ, пишется особой лигатурой.")],
  ["jna", "ज्ञ", "jña", ["c-ja", "c-nya"], L("j + ñ, written as a special ligature. Its pronunciation differs between traditions.", "j + ñ, пишется особой лигатурой. Произношение различается в разных традициях.")],
  ["tra", "त्र", "tra", ["c-ta", "c-ra"], L("t + r: after a consonant, r is written as a slanted stroke.", "t + r: после согласной r пишется косой чертой.")],
  ["shra", "श्र", "śra", ["c-sha", "c-ra"], L("ś + r: a common ligature shape.", "ś + r: распространённая форма лигатуры.")],
  ["pra", "प्र", "pra", ["c-pa", "c-ra"], L("p + r: r as a slanted stroke at the bottom.", "p + r: r в виде косой черты внизу.")],
  ["rka", "र्क", "rka", ["c-ra", "c-ka"], L("r + k: before a consonant, r is written as a hook above (repha).", "r + k: перед согласной r пишется крючком сверху (repha).")],
  ["dya", "द्य", "dya", ["c-da", "c-ya"], L("d + y: written as a stacked or joined form depending on the font.", "d + y: пишется составной формой, в зависимости от шрифта.")],
  ["dva", "द्व", "dva", ["c-da", "c-va"], L("d + v: often written one above the other.", "d + v: часто пишутся одна над другой.")],
  ["kta", "क्त", "kta", ["c-ka", "c-ta"], L("k + t: a joined form.", "k + t: слитная форма.")],
  ["sta", "स्त", "sta", ["c-sa", "c-ta"], L("s + t: s loses its vertical stroke and joins t.", "s + t: s теряет вертикальную черту и соединяется с t.")],
  ["nta", "न्त", "nta", ["c-na", "c-ta"], L("n + t: n loses its vertical stroke and joins t.", "n + t: n теряет вертикальную черту и соединяется с t.")],
  ["ddha", "द्ध", "ddha", ["c-da", "c-dha"], L("d + dh: written one above the other.", "d + dh: пишутся одна над другой.")],
];

const conjuncts: ConjunctSymbol[] = CONJ_ROWS.map(([id, text, iast, components, note]) => ({
  id: `j-${id}`,
  category: "conjunct",
  display: text,
  text,
  iast,
  codepoints: codepoints(text),
  name: L(iast, iast),
  explanation: L(
    `${note.en} The exact shape depends on the font.`,
    `${note.ru} Точная форма зависит от шрифта.`,
  ),
  pronunciation: join(L("The consonants are pronounced in sequence, without a vowel between them.", "Согласные произносятся подряд, без гласной между ними."), " ", CAVEAT),
  provenance: ALPHABET_PROVENANCE,
  components,
}));

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export const VOWELS: readonly VowelSymbol[] = vowels;
export const CONSONANTS: readonly ConsonantSymbol[] = consonants;
export const VOWEL_SIGNS: readonly VowelSignSymbol[] = vowelSigns;
export const SPECIAL_SIGNS: readonly SpecialSymbol[] = specials;
export const DIGITS: readonly DigitSymbol[] = digits;
export const CONJUNCTS: readonly ConjunctSymbol[] = conjuncts;

export const ALL_SYMBOLS: readonly DevanagariSymbol[] = [
  ...vowels,
  ...consonants,
  ...vowelSigns,
  ...specials,
  ...digits,
  ...conjuncts,
];

const BY_ID = new Map(ALL_SYMBOLS.map((s) => [s.id, s]));

export function getSymbol(id: string): DevanagariSymbol | undefined {
  return BY_ID.get(id);
}

export const CONSONANT_GROUPS: readonly ConsonantGroup[] = [
  "velar", "palatal", "retroflex", "dental", "labial", "semivowel", "sibilant",
];

export function consonantsInGroup(group: ConsonantGroup): ConsonantSymbol[] {
  return consonants.filter((c) => c.group === group);
}

/** Syllables of a consonant with every vowel sign (the traditional "bārākhaḍī" pattern). */
export function syllablesFor(consonant: ConsonantSymbol): Array<{ text: string; iast: string }> {
  return [
    { text: consonant.text, iast: consonant.iast },
    ...vowelSigns.map((m) => ({ text: consonant.text + m.text, iast: consonant.root + m.iast })),
  ];
}
