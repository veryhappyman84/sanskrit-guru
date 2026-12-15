/**
 * Deterministic exercises (D01.5, audited in A01-002). No AI is involved:
 * questions, options and answers are derived from the dataset with a seeded
 * PRNG, so the same seed always yields the same quiz and the same answers.
 *
 * Correctness rules (tested exhaustively over the dataset and many seeds):
 * - exactly one option is correct, and no two options look the same;
 * - option ids never reveal which option is correct;
 * - ambiguous cases are excluded: ॐ is not asked IAST→sign (oṃ is also ओं);
 *   classification never offers "consonant" for a conjunct or "vowel" for a
 *   vowel sign; group questions never offer a stop group with the same place
 *   of articulation as the semivowel/sibilant asked about;
 * - digits are only compared with digits, letters only with letters.
 */
import {
  ALL_SYMBOLS,
  CATEGORY_LABEL,
  CONSONANTS,
  GROUP_LABEL,
  MANNER_LABEL,
  PLACE_LABEL,
  VOWEL_SIGNS,
  getSymbol,
} from "./alphabet";
import type { ConsonantSymbol, DevanagariSymbol, Localized, SymbolCategory } from "./types";

export const EXERCISE_TYPES = [
  "symbol_to_iast", // recognition: Devanagari → IAST
  "iast_to_symbol", // IAST → Devanagari
  "classify", // vowel / consonant / sign … identification
  "consonant_group", // articulation group of a consonant
  "matra_recognition", // which vowel sign is in this syllable
  "syllable_reading", // read a consonant + vowel-sign syllable
] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

/** What is shown: Devanagari text (script-switchable), fixed IAST, or a localized label. */
export type Display =
  | { kind: "deva"; text: string; iast: string }
  | { kind: "iast"; text: string }
  | { kind: "label"; text: Localized };

export interface Option {
  id: string;
  display: Display;
}

export interface Question {
  id: string;
  type: ExerciseType;
  /** Symbol the question is about (for progress and mistakes). */
  symbolId: string;
  prompt: Display;
  options: Option[];
  correctOptionId: string;
  explanation: Localized;
}

// ---------------------------------------------------------------------------
// Seeded PRNG (mulberry32)
// ---------------------------------------------------------------------------
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a: turns a quiz key and attempt number into a reproducible seed. */
export function seedFor(key: string, attempt: number): number {
  let h = 0x811c9dc5;
  for (const ch of `${key}#${attempt}`) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return h;
}

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Pick `n` distinct items from `pool` that are not in `exclude` (by key). */
function pickDistinct<T>(pool: readonly T[], n: number, key: (t: T) => string, exclude: Set<string>, rng: () => number): T[] {
  const out: T[] = [];
  for (const item of shuffle(pool, rng)) {
    const k = key(item);
    if (exclude.has(k)) continue;
    exclude.add(k);
    out.push(item);
    if (out.length === n) break;
  }
  return out;
}

const OPTION_COUNT = 4;
/** Marks are shown on the dotted circle (◌ं), letters as they are. */
const deva = (s: { display: string; iast: string }): Display => ({ kind: "deva", text: s.display, iast: s.iast });
const iastD = (text: string): Display => ({ kind: "iast", text });

/** Symbols that can be read aloud as a unit (excludes signs with no standalone IAST, like virāma). */
function readable(symbols: readonly DevanagariSymbol[]) {
  return symbols.filter((s) => s.iast !== "" && s.category !== "vowel_sign");
}

/** Digits are compared with digits, everything else with non-digits (avoids 0 vs o). */
const sameFamily = (a: DevanagariSymbol, b: DevanagariSymbol) => (a.category === "digit") === (b.category === "digit");

/** Distractor pool: the quiz's own symbols if there are enough, otherwise the whole alphabet. */
function distractorPool(pool: readonly DevanagariSymbol[], key: (s: DevanagariSymbol) => string, target: DevanagariSymbol) {
  const own = readable(pool).filter((s) => key(s) !== key(target) && sameFamily(s, target));
  return new Set(own.map(key)).size >= OPTION_COUNT - 1
    ? own
    : readable(ALL_SYMBOLS).filter((s) => key(s) !== key(target) && sameFamily(s, target));
}

/** Symbols whose IAST maps back to more than one Devanagari form (see TRANSLITERATION.md). */
const AMBIGUOUS_IAST_TARGETS = new Set(["s-om"]);

function finish(
  base: Omit<Question, "options" | "correctOptionId">,
  correct: Option,
  distractors: Option[],
  rng: () => number,
): Question {
  const options = shuffle([correct, ...distractors], rng);
  return { ...base, options, correctOptionId: correct.id };
}

// ---------------------------------------------------------------------------
// Question builders
// ---------------------------------------------------------------------------
function symbolToIast(target: DevanagariSymbol, pool: readonly DevanagariSymbol[], rng: () => number, n: number): Question {
  const others = pickDistinct(distractorPool(pool, (s) => s.iast, target), OPTION_COUNT - 1, (s) => s.iast, new Set([target.iast]), rng);
  return finish(
    {
      id: `q${n}-${target.id}-s2i`,
      type: "symbol_to_iast",
      symbolId: target.id,
      prompt: deva(target),
      explanation: { en: `${target.text} is written ${target.iast} in IAST.`, ru: `${target.text} в IAST записывается как ${target.iast}.` },
    },
    { id: target.id, display: iastD(target.iast) },
    others.map((s) => ({ id: s.id, display: iastD(s.iast) })),
    rng,
  );
}

function iastToSymbol(target: DevanagariSymbol, pool: readonly DevanagariSymbol[], rng: () => number, n: number): Question {
  const others = pickDistinct(distractorPool(pool, (s) => s.display, target).filter((s) => !AMBIGUOUS_IAST_TARGETS.has(s.id)), OPTION_COUNT - 1, (s) => s.display, new Set([target.display]), rng);
  return finish(
    {
      id: `q${n}-${target.id}-i2s`,
      type: "iast_to_symbol",
      symbolId: target.id,
      prompt: iastD(target.iast),
      explanation: { en: `${target.iast} is written ${target.text} in Devanagari.`, ru: `${target.iast} на деванагари пишется ${target.text}.` },
    },
    { id: target.id, display: deva(target) },
    others.map((s) => ({ id: s.id, display: deva(s) })),
    rng,
  );
}

const CLASSIFY_CHOICES: SymbolCategory[] = ["vowel", "consonant", "vowel_sign", "special", "digit", "conjunct"];

/** Categories that are arguably also correct for a target, so they are never offered as wrong answers. */
const CLASSIFY_OVERLAP: Partial<Record<SymbolCategory, SymbolCategory[]>> = {
  conjunct: ["consonant"], // a conjunct is made of consonants
  vowel_sign: ["vowel"], // a vowel sign writes a vowel
};

function classify(target: DevanagariSymbol, _pool: readonly DevanagariSymbol[], rng: () => number, n: number): Question {
  const excluded = new Set<string>([target.category, ...(CLASSIFY_OVERLAP[target.category] ?? [])]);
  const wrong = pickDistinct(CLASSIFY_CHOICES, OPTION_COUNT - 1, (c) => c, excluded, rng);
  const label = CATEGORY_LABEL[target.category];
  return finish(
    {
      id: `q${n}-${target.id}-cls`,
      type: "classify",
      symbolId: target.id,
      prompt: { kind: "deva", text: target.display, iast: target.iast || target.display },
      explanation: { en: `${target.display} is a ${label.en.toLowerCase()}.`, ru: `${target.display}: ${label.ru.toLowerCase()}.` },
    },
    { id: target.category, display: { kind: "label", text: label } },
    wrong.map((c) => ({ id: c, display: { kind: "label", text: CATEGORY_LABEL[c] } })),
    rng,
  );
}

const GROUPS = ["velar", "palatal", "retroflex", "dental", "labial", "semivowel", "sibilant"] as const;

/** Stop groups that share a place of articulation with a semivowel or sibilant (e.g. य is palatal). */
export function overlappingGroups(c: ConsonantSymbol): string[] {
  if (c.group !== "semivowel" && c.group !== "sibilant") return [];
  const byPlace: Record<string, string[]> = {
    palatal: ["palatal"],
    retroflex: ["retroflex"],
    dental: ["dental"],
    dental_labial: ["dental", "labial"],
    glottal: ["velar"], // h is traditionally counted as kaṇṭhya
  };
  return byPlace[c.place] ?? [];
}

function consonantGroup(target: ConsonantSymbol, rng: () => number, n: number): Question {
  const excluded = new Set<string>([target.group, ...overlappingGroups(target)]);
  const wrong = pickDistinct(GROUPS, OPTION_COUNT - 1, (g) => g, excluded, rng);
  return finish(
    {
      id: `q${n}-${target.id}-grp`,
      type: "consonant_group",
      symbolId: target.id,
      prompt: deva(target),
      explanation: {
        en: `${target.text} (${target.iast}) belongs to the ${GROUP_LABEL[target.group].en.toLowerCase()}: ${PLACE_LABEL[target.place].en}, ${MANNER_LABEL[target.manner].en}.`,
        ru: `${target.text} (${target.iast}) относится к группе «${GROUP_LABEL[target.group].ru}»: ${PLACE_LABEL[target.place].ru}, ${MANNER_LABEL[target.manner].ru}.`,
      },
    },
    { id: target.group, display: { kind: "label", text: GROUP_LABEL[target.group] } },
    wrong.map((g) => ({ id: g, display: { kind: "label", text: GROUP_LABEL[g] } })),
    rng,
  );
}

function matraRecognition(target: DevanagariSymbol, rng: () => number, n: number): Question {
  // Target is a vowel sign; pair it with a consonant to form a syllable.
  const sign = VOWEL_SIGNS.find((m) => m.id === target.id) ?? VOWEL_SIGNS[0]!;
  const consonant = CONSONANTS[Math.floor(rng() * CONSONANTS.length)]!;
  const syllable = consonant.text + sign.text;
  const others = pickDistinct(VOWEL_SIGNS, OPTION_COUNT - 1, (m) => m.id, new Set([sign.id]), rng);
  return finish(
    {
      id: `q${n}-${sign.id}-mat`,
      type: "matra_recognition",
      symbolId: sign.id,
      prompt: { kind: "deva", text: syllable, iast: consonant.root + sign.iast },
      explanation: {
        en: `${syllable} = ${consonant.text} + ${sign.display}: the vowel sign for ${sign.iast} (${consonant.root}${sign.iast}).`,
        ru: `${syllable} = ${consonant.text} + ${sign.display}: знак гласной ${sign.iast} (${consonant.root}${sign.iast}).`,
      },
    },
    { id: sign.id, display: { kind: "deva", text: sign.display, iast: sign.iast } },
    others.map((m) => ({ id: m.id, display: { kind: "deva", text: m.display, iast: m.iast } })),
    rng,
  );
}

function syllableReading(target: DevanagariSymbol, rng: () => number, n: number): Question {
  const consonant =
    target.category === "consonant" ? target : CONSONANTS[Math.floor(rng() * CONSONANTS.length)]!;
  const sign =
    target.category === "vowel_sign"
      ? VOWEL_SIGNS.find((m) => m.id === target.id)!
      : VOWEL_SIGNS[Math.floor(rng() * VOWEL_SIGNS.length)]!;
  const correct = consonant.root + sign.iast;
  const text = consonant.text + sign.text;
  // Distractors: same consonant with another sign, or another consonant with the same sign.
  const candidates = [
    ...VOWEL_SIGNS.filter((m) => m.id !== sign.id).map((m) => consonant.root + m.iast),
    ...CONSONANTS.filter((c) => c.id !== consonant.id).map((c) => c.root + sign.iast),
  ];
  const wrong = pickDistinct(candidates, OPTION_COUNT - 1, (s) => s, new Set([correct]), rng);
  return finish(
    {
      id: `q${n}-${target.id}-syl`,
      type: "syllable_reading",
      symbolId: target.category === "vowel_sign" ? sign.id : consonant.id,
      prompt: { kind: "deva", text, iast: correct },
      explanation: {
        en: `${text} = ${consonant.text} (${consonant.root}) + ${sign.display} (${sign.iast}) → ${correct}.`,
        ru: `${text} = ${consonant.text} (${consonant.root}) + ${sign.display} (${sign.iast}) → ${correct}.`,
      },
    },
    { id: `syl:${correct}`, display: iastD(correct) },
    wrong.map((w) => ({ id: `syl:${w}`, display: iastD(w) })),
    rng,
  );
}

/** Which exercise types make sense for a symbol. */
export function typesFor(symbol: DevanagariSymbol): ExerciseType[] {
  const t: ExerciseType[] = ["classify"];
  if (symbol.iast !== "" && symbol.category !== "vowel_sign") {
    t.push("symbol_to_iast");
    if (!AMBIGUOUS_IAST_TARGETS.has(symbol.id)) t.push("iast_to_symbol");
  }
  if (symbol.category === "consonant") t.push("consonant_group", "syllable_reading");
  if (symbol.category === "vowel_sign") t.push("matra_recognition", "syllable_reading");
  return t;
}

export interface QuizOptions {
  /** Symbols the quiz is about. */
  symbolIds: readonly string[];
  /** Restrict to one exercise type, or mix all applicable types. */
  type?: ExerciseType | "mixed";
  count: number;
  seed: number;
}

/** Build a deterministic quiz. Same options → same questions, order and answers. */
export function generateQuiz(opts: QuizOptions): Question[] {
  const rng = createRng(opts.seed);
  const pool = opts.symbolIds.map((id) => getSymbol(id)).filter((s): s is DevanagariSymbol => Boolean(s));
  if (pool.length === 0) return [];
  const wanted = opts.type ?? "mixed";
  const eligible = pool.filter((s) => wanted === "mixed" || typesFor(s).includes(wanted));
  if (eligible.length === 0) return [];

  const questions: Question[] = [];
  let order = shuffle(eligible, rng);
  for (let n = 0; n < opts.count; n++) {
    if (n > 0 && n % order.length === 0) order = shuffle(eligible, rng);
    const target = order[n % order.length]!;
    const types = typesFor(target);
    const type = wanted === "mixed" ? types[Math.floor(rng() * types.length)]! : wanted;
    questions.push(buildQuestion(type, target, pool, rng, n));
  }
  return questions;
}

function buildQuestion(type: ExerciseType, target: DevanagariSymbol, pool: readonly DevanagariSymbol[], rng: () => number, n: number): Question {
  switch (type) {
    case "symbol_to_iast":
      return symbolToIast(target, pool, rng, n);
    case "iast_to_symbol":
      return iastToSymbol(target, pool, rng, n);
    case "classify":
      return classify(target, pool, rng, n);
    case "consonant_group":
      return consonantGroup(target as ConsonantSymbol, rng, n);
    case "matra_recognition":
      return matraRecognition(target, rng, n);
    case "syllable_reading":
      return syllableReading(target, rng, n);
  }
}

/** Build one question about a given symbol (used by the exhaustive correctness tests). */
export function questionFor(type: ExerciseType, symbolId: string, seed: number, poolIds: readonly string[] = ALL_SYMBOLS.map((s) => s.id)): Question | null {
  const target = getSymbol(symbolId);
  if (!target || !typesFor(target).includes(type)) return null;
  const pool = poolIds.map((id) => getSymbol(id)).filter((s): s is DevanagariSymbol => Boolean(s));
  return buildQuestion(type, target, pool, createRng(seed), 0);
}

// ---------------------------------------------------------------------------
// Grading
// ---------------------------------------------------------------------------
export interface Grade {
  questionId: string;
  symbolId: string;
  chosenOptionId: string;
  correct: boolean;
}

export function gradeAnswer(q: Question, chosenOptionId: string): Grade {
  return { questionId: q.id, symbolId: q.symbolId, chosenOptionId, correct: chosenOptionId === q.correctOptionId };
}

export interface QuizScore {
  total: number;
  correct: number;
  /** Percentage 0–100, rounded to the nearest integer. */
  score: number;
  /** Symbol ids answered wrongly (with repeats). */
  mistakes: string[];
}

export function scoreQuiz(grades: readonly Grade[]): QuizScore {
  const correct = grades.filter((g) => g.correct).length;
  const total = grades.length;
  return {
    total,
    correct,
    score: total === 0 ? 0 : Math.round((correct / total) * 100),
    mistakes: grades.filter((g) => !g.correct).map((g) => g.symbolId),
  };
}
