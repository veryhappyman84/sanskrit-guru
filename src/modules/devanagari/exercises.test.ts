import { describe, expect, it } from "vitest";
import { devanagariToIast } from "@/modules/sanskrit";
import { ALL_SYMBOLS, DOTTED_CIRCLE, getSymbol } from "./alphabet";
import { EXERCISE_TYPES, createRng, generateQuiz, gradeAnswer, scoreQuiz, shuffle, typesFor, type Question } from "./exercises";
import { LESSONS } from "./lessons";

const allIds = ALL_SYMBOLS.map((s) => s.id);

function correctOption(q: Question) {
  return q.options.find((o) => o.id === q.correctOptionId)!;
}

describe("deterministic generation (D01.5)", () => {
  it("same seed → identical quiz; different seed → different quiz", () => {
    const a = generateQuiz({ symbolIds: allIds, count: 20, seed: 7 });
    const b = generateQuiz({ symbolIds: allIds, count: 20, seed: 7 });
    const c = generateQuiz({ symbolIds: allIds, count: 20, seed: 8 });
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it("PRNG and shuffle are reproducible", () => {
    const r1 = createRng(1);
    const r2 = createRng(1);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);
    expect(shuffle([1, 2, 3, 4, 5], createRng(3))).toEqual(shuffle([1, 2, 3, 4, 5], createRng(3)));
  });

  it.each(EXERCISE_TYPES)("type %s: 4 distinct options, exactly one correct", (type) => {
    for (let seed = 1; seed <= 30; seed++) {
      const qs = generateQuiz({ symbolIds: allIds, type, count: 10, seed });
      expect(qs.length).toBe(10);
      for (const q of qs) {
        expect(q.type).toBe(type);
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options.map((o) => o.id)).size).toBe(4);
        const labels = q.options.map((o) => JSON.stringify(o.display));
        expect(new Set(labels).size, q.id).toBe(4);
        expect(q.options.filter((o) => o.id === q.correctOptionId)).toHaveLength(1);
        expect(q.explanation.en.length).toBeGreaterThan(0);
        expect(q.explanation.ru.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("answers are correct by construction", () => {
  const qs = (type: (typeof EXERCISE_TYPES)[number]) =>
    Array.from({ length: 20 }, (_, i) => generateQuiz({ symbolIds: allIds, type, count: 10, seed: i + 1 })).flat();

  it("symbol_to_iast: correct option is the IAST of the prompt", () => {
    for (const q of qs("symbol_to_iast")) {
      const prompt = q.prompt as { text: string };
      const opt = correctOption(q).display as { text: string };
      expect(opt.text).toBe(getSymbol(q.symbolId)!.iast);
      expect(devanagariToIast(prompt.text.replaceAll(DOTTED_CIRCLE, ""))).toBe(opt.text);
    }
  });

  it("iast_to_symbol: correct option transliterates to the prompt", () => {
    for (const q of qs("iast_to_symbol")) {
      const opt = correctOption(q).display as { text: string };
      expect(devanagariToIast(opt.text.replaceAll(DOTTED_CIRCLE, ""))).toBe((q.prompt as { text: string }).text);
    }
  });

  it("classify: correct option is the symbol category", () => {
    for (const q of qs("classify")) expect(q.correctOptionId).toBe(getSymbol(q.symbolId)!.category);
  });

  it("consonant_group: correct option is the consonant group", () => {
    for (const q of qs("consonant_group")) {
      const s = getSymbol(q.symbolId)!;
      expect(s.category).toBe("consonant");
      expect(q.correctOptionId).toBe((s as { group: string }).group);
    }
  });

  it("matra_recognition: the syllable contains the correct vowel sign", () => {
    for (const q of qs("matra_recognition")) {
      const sign = getSymbol(q.correctOptionId)!;
      expect((q.prompt as { text: string }).text.endsWith(sign.text)).toBe(true);
    }
  });

  it("syllable_reading: the correct IAST is the transliteration of the syllable", () => {
    for (const q of qs("syllable_reading")) {
      expect(devanagariToIast((q.prompt as { text: string }).text)).toBe((correctOption(q).display as { text: string }).text);
    }
  });

  it("works on every lesson's symbols", () => {
    for (const lesson of LESSONS) {
      const quiz = generateQuiz({ symbolIds: lesson.symbolIds, count: 8, seed: 11 });
      expect(quiz.length, lesson.id).toBe(8);
      for (const q of quiz) expect(lesson.symbolIds).toContain(q.symbolId);
    }
  });

  it("typesFor never offers IAST questions for signs without standalone IAST", () => {
    expect(typesFor(getSymbol("s-virama")!)).toEqual(["classify"]);
    expect(typesFor(getSymbol("m-aa")!)).toEqual(["classify", "matra_recognition", "syllable_reading"]);
  });

  it("returns no questions for unknown symbols or impossible type filters", () => {
    expect(generateQuiz({ symbolIds: ["nope"], count: 5, seed: 1 })).toEqual([]);
    expect(generateQuiz({ symbolIds: ["d-1"], type: "consonant_group", count: 5, seed: 1 })).toEqual([]);
  });
});

describe("scoring", () => {
  it("grades and scores deterministically", () => {
    const quiz = generateQuiz({ symbolIds: allIds, count: 5, seed: 3 });
    const grades = quiz.map((q, i) => gradeAnswer(q, i < 3 ? q.correctOptionId : "wrong"));
    expect(grades.map((g) => g.correct)).toEqual([true, true, true, false, false]);
    const s = scoreQuiz(grades);
    expect(s).toMatchObject({ total: 5, correct: 3, score: 60 });
    expect(s.mistakes).toEqual([quiz[3]!.symbolId, quiz[4]!.symbolId]);
  });

  it("rounds percentages and handles empty quizzes", () => {
    const q = generateQuiz({ symbolIds: allIds, count: 3, seed: 1 });
    expect(scoreQuiz([gradeAnswer(q[0]!, q[0]!.correctOptionId), gradeAnswer(q[1]!, "x"), gradeAnswer(q[2]!, "x")]).score).toBe(33);
    expect(scoreQuiz([])).toEqual({ total: 0, correct: 0, score: 0, mistakes: [] });
  });
});
