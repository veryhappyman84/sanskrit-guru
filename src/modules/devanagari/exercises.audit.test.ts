/**
 * A01-002: exhaustive correctness audit of all six exercise types.
 * Every symbol × every applicable type × many seeds is generated and checked against
 * an INDEPENDENT oracle (the transliterator and the dataset fields), not against the
 * generator's own notion of the correct answer.
 */
import { describe, expect, it } from "vitest";
import { devanagariToIast } from "@/modules/sanskrit";
import { ALL_SYMBOLS, DOTTED_CIRCLE, getSymbol } from "./alphabet";
import { EXERCISE_TYPES, overlappingGroups, questionFor, typesFor, type Display, type ExerciseType, type Question } from "./exercises";
import { LESSONS } from "./lessons";
import type { ConsonantSymbol } from "./types";

const SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);

const textOf = (d: Display) => (d.kind === "label" ? d.text.en : d.text);
/** Normalize for "looks the same" comparisons (NFC, case, anusvāra variants). */
const canon = (s: string) => s.normalize("NFC").toLowerCase().replace(/ṁ/g, "ṃ").trim();
const stripCircle = (s: string) => s.replaceAll(DOTTED_CIRCLE, "");

/** Independent oracle: which options are correct for this question? */
function oracleCorrect(q: Question): string[] {
  const s = getSymbol(q.symbolId)!;
  const prompt = textOf(q.prompt);
  return q.options
    .filter((o) => {
      const t = textOf(o.display);
      switch (q.type) {
        case "symbol_to_iast":
          return canon(t) === canon(devanagariToIast(stripCircle(prompt)));
        case "iast_to_symbol":
          return canon(devanagariToIast(stripCircle(t))) === canon(prompt);
        case "classify":
          return o.id === s.category;
        case "consonant_group":
          return o.id === (s as ConsonantSymbol).group;
        case "matra_recognition":
          return prompt.endsWith(stripCircle(t));
        case "syllable_reading":
          return canon(t) === canon(devanagariToIast(prompt));
      }
    })
    .map((o) => o.id);
}

const all: Array<{ q: Question; type: ExerciseType; symbolId: string; seed: number }> = [];
for (const s of ALL_SYMBOLS) {
  for (const type of typesFor(s)) {
    for (const seed of SEEDS) {
      const q = questionFor(type, s.id, seed);
      if (q) all.push({ q, type, symbolId: s.id, seed });
    }
  }
}

describe("exhaustive exercise audit (A01-002)", () => {
  it("covers every symbol with at least one exercise type and every type with many questions", () => {
    for (const s of ALL_SYMBOLS) expect(typesFor(s).length, s.id).toBeGreaterThan(0);
    for (const type of EXERCISE_TYPES) expect(all.filter((x) => x.type === type).length, type).toBeGreaterThan(200);
    expect(all.length).toBeGreaterThan(4000);
  });

  it("every question has exactly one correct option, confirmed by an independent oracle", () => {
    const failures: string[] = [];
    for (const { q, symbolId, seed } of all) {
      const correct = oracleCorrect(q);
      if (correct.length !== 1 || correct[0] !== q.correctOptionId) {
        failures.push(`${q.type} ${symbolId} seed=${seed}: oracle=${JSON.stringify(correct)} generator=${q.correctOptionId}`);
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it("no two options look the same (after normalization)", () => {
    const failures: string[] = [];
    for (const { q, symbolId, seed } of all) {
      const shown = q.options.map((o) => canon(textOf(o.display)));
      if (new Set(shown).size !== shown.length) failures.push(`${q.type} ${symbolId} seed=${seed}: ${shown.join(" | ")}`);
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it("option ids never reveal the correct answer", () => {
    for (const { q } of all) {
      for (const o of q.options) {
        expect(o.id).not.toMatch(/^(ok|no|correct|wrong|right):/i);
      }
      const prefixes = new Set(q.options.map((o) => o.id.split(":")[0]));
      // Either all ids share one scheme, or they are plain symbol/category ids.
      expect(prefixes.size === 1 || q.options.every((o) => !o.id.includes(":"))).toBe(true);
    }
  });

  it("digits are only compared with digits, letters only with letters", () => {
    for (const { q, symbolId } of all.filter((x) => x.type === "symbol_to_iast" || x.type === "iast_to_symbol")) {
      const isDigit = getSymbol(symbolId)!.category === "digit";
      for (const o of q.options) expect(getSymbol(o.id)!.category === "digit", `${q.id} ${o.id}`).toBe(isDigit);
    }
  });

  it("ambiguous IAST→sign cases are excluded (ॐ vs ओं)", () => {
    expect(all.some((x) => x.type === "iast_to_symbol" && x.symbolId === "s-om")).toBe(false);
    expect(all.some((x) => x.type === "symbol_to_iast" && x.symbolId === "s-om")).toBe(true);
    expect(all.some((x) => x.type === "iast_to_symbol" && x.q.options.some((o) => o.id === "s-om"))).toBe(false);
  });

  it("classification never offers an arguably-correct category as wrong", () => {
    for (const { q, symbolId } of all.filter((x) => x.type === "classify")) {
      const cat = getSymbol(symbolId)!.category;
      const ids = q.options.map((o) => o.id);
      if (cat === "conjunct") expect(ids).not.toContain("consonant");
      if (cat === "vowel_sign") expect(ids).not.toContain("vowel");
    }
  });

  it("group questions never offer a stop group sharing the place of a semivowel or sibilant", () => {
    for (const { q, symbolId } of all.filter((x) => x.type === "consonant_group")) {
      const c = getSymbol(symbolId) as ConsonantSymbol;
      for (const g of overlappingGroups(c)) expect(q.options.map((o) => o.id), `${symbolId}`).not.toContain(g);
    }
    expect(overlappingGroups(getSymbol("c-ya") as ConsonantSymbol)).toEqual(["palatal"]);
    expect(overlappingGroups(getSymbol("c-va") as ConsonantSymbol)).toEqual(["dental", "labial"]);
    expect(overlappingGroups(getSymbol("c-ka") as ConsonantSymbol)).toEqual([]);
  });

  it("marks are shown on the dotted circle so they are legible as options and prompts", () => {
    for (const { q } of all.filter((x) => x.type === "symbol_to_iast" || x.type === "iast_to_symbol")) {
      for (const d of [q.prompt, ...q.options.map((o) => o.display)]) {
        if (d.kind !== "deva") continue;
        const first = [...d.text][0]!;
        // A string may not start with a combining mark (it would render on nothing).
        expect(/\p{M}/u.test(first), d.text).toBe(false);
      }
    }
  });

  it("IAST→sign prompts are always IAST and options always Devanagari (D-18)", () => {
    for (const { q } of all.filter((x) => x.type === "iast_to_symbol")) {
      expect(q.prompt.kind).toBe("iast");
      for (const o of q.options) expect(o.display.kind).toBe("deva");
    }
    for (const { q } of all.filter((x) => x.type !== "iast_to_symbol" && x.type !== "classify" && x.type !== "consonant_group")) {
      expect(q.prompt.kind, q.type).toBe("deva");
    }
  });

  it("lesson-scoped quizzes also satisfy the oracle", () => {
    for (const lesson of LESSONS) {
      for (const type of EXERCISE_TYPES) {
        for (const id of lesson.symbolIds) {
          for (const seed of [1, 2, 3]) {
            const q = questionFor(type, id, seed, lesson.symbolIds);
            if (!q) continue;
            expect(oracleCorrect(q), `${lesson.id} ${type} ${id}`).toEqual([q.correctOptionId]);
          }
        }
      }
    }
  });
});
