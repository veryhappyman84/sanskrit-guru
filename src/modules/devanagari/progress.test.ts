import { describe, expect, it } from "vitest";
import {
  PROGRESS_STORAGE_KEY,
  applyProgress,
  createProgressStore,
  emptyProgress,
  flashcardQueue,
  parseProgress,
  serializeProgress,
  topMistakes,
  type StorageLike,
} from "./progress";

const NOW = new Date("2026-12-15T12:00:00Z");

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

let seq = 0;
/** A consistent quiz result: score and mistakes follow from correct/total. */
const quiz = (over: Partial<{ id: string; lessonId: string | null; correct: number; total: number; mistakes: string[] }> = {}) => {
  const total = over.total ?? (over.lessonId === null ? 5 : 10);
  const correct = over.correct ?? total - 1;
  return {
    type: "quiz_completed" as const,
    id: over.id ?? `q${++seq}`,
    lessonId: over.lessonId === undefined ? "l03-velars" : over.lessonId,
    exerciseType: "mixed",
    total,
    correct,
    score: Math.round((correct / total) * 100),
    mistakes: over.mistakes ?? Array.from({ length: total - correct }, () => "c-kha"),
  };
};

describe("versioned parsing (D01.6)", () => {
  it("empty storage → empty progress", () => {
    expect(parseProgress(null)).toEqual({ progress: emptyProgress(), status: "empty" });
  });

  it("round-trips a valid v2 document", () => {
    const p = applyProgress(emptyProgress(), { type: "set_learned", symbolId: "v-a", learned: true }, NOW);
    const back = parseProgress(serializeProgress(p));
    expect(back.status).toBe("ok");
    expect(back.progress).toEqual(p);
  });

  it("migrates the unversioned legacy shape", () => {
    const r = parseProgress(JSON.stringify({ learned: ["v-a", "c-ka", "gone"] }));
    expect(r.status).toBe("migrated");
    expect(r.progress.version).toBe(2);
    expect(r.progress.learnedSymbols).toEqual(["v-a", "c-ka"]);
  });

  it.each([["not json"], [JSON.stringify({ version: 2 })], [JSON.stringify({ version: 1, learnedSymbols: "x" })], [JSON.stringify([1, 2])]])(
    "resets invalid data: %s",
    (raw) => {
      expect(parseProgress(raw)).toEqual({ progress: emptyProgress(), status: "reset_invalid" });
    },
  );

  it("drops unknown symbol and lesson ids", () => {
    const doc = {
      ...emptyProgress(),
      learnedSymbols: ["v-a", "zz"],
      completedLessons: ["l01-simple-vowels", "x"],
      lessonEvidence: { "l01-simple-vowels": { source: "migrated_v1" }, x: { source: "migrated_v1" } },
      mistakes: { "c-ka": 2, bad: 1 },
    };
    const r = parseProgress(JSON.stringify(doc));
    expect(r.progress.learnedSymbols).toEqual(["v-a"]);
    expect(r.progress.completedLessons).toEqual(["l01-simple-vowels"]);
    expect(r.progress.mistakes).toEqual({ "c-ka": 2 });
  });
});

describe("actions", () => {
  it("marks and unmarks learned symbols; ignores unknown ids", () => {
    let p = applyProgress(emptyProgress(), { type: "set_learned", symbolId: "c-ka", learned: true }, NOW);
    p = applyProgress(p, { type: "set_learned", symbolId: "c-ka", learned: true }, NOW);
    expect(p.learnedSymbols).toEqual(["c-ka"]);
    expect(applyProgress(p, { type: "set_learned", symbolId: "zz", learned: true }, NOW)).toBe(p);
    expect(applyProgress(p, { type: "set_learned", symbolId: "c-ka", learned: false }, NOW).learnedSymbols).toEqual([]);
  });

  it("completes a lesson only with a passing score", () => {
    const pass = applyProgress(emptyProgress(), quiz({ correct: 8 }), NOW);
    expect(pass.completedLessons).toEqual(["l03-velars"]);
    const fail = applyProgress(emptyProgress(), quiz({ correct: 7 }), NOW);
    expect(fail.completedLessons).toEqual([]);
    expect(applyProgress(emptyProgress(), quiz({ lessonId: null, correct: 5 }), NOW).completedLessons).toEqual([]);
  });

  it("records quiz results and counts mistakes", () => {
    let p = applyProgress(emptyProgress(), quiz({ correct: 7, mistakes: ["c-kha", "c-kha", "c-ga"] }), NOW);
    p = applyProgress(p, quiz({ correct: 9, mistakes: ["c-ga"] }), NOW);
    expect(p.quizResults).toHaveLength(2);
    expect(p.quizResults[1]).toMatchObject({ lessonId: "l03-velars", score: 90, total: 10, correct: 9, at: NOW.toISOString() });
    expect(p.mistakes).toEqual({ "c-kha": 2, "c-ga": 2 });
    expect(topMistakes(p)).toEqual(["c-ga", "c-kha"]);
  });

  it("keeps at most 100 quiz results", () => {
    let p = emptyProgress();
    for (let i = 0; i < 105; i++) p = applyProgress(p, quiz({ lessonId: null }), NOW);
    expect(p.quizResults).toHaveLength(100);
  });

  it("flashcards move between Leitner boxes 1..5", () => {
    let p = emptyProgress();
    for (let i = 0; i < 7; i++) p = applyProgress(p, { type: "flashcard_reviewed", symbolId: "v-a", knew: true }, NOW);
    expect(p.flashcards["v-a"]).toEqual({ box: 5, reviews: 7 });
    p = applyProgress(p, { type: "flashcard_reviewed", symbolId: "v-a", knew: false }, NOW);
    expect(p.flashcards["v-a"]).toEqual({ box: 1, reviews: 8 });
  });

  it("flashcard queue puts weakest cards first, deterministically", () => {
    let p = applyProgress(emptyProgress(), { type: "flashcard_reviewed", symbolId: "v-a", knew: true }, NOW);
    p = applyProgress(p, { type: "flashcard_reviewed", symbolId: "v-a", knew: true }, NOW);
    p = applyProgress(p, { type: "flashcard_reviewed", symbolId: "v-i", knew: false }, NOW);
    expect(flashcardQueue(p, ["v-a", "v-aa", "v-i"])).toEqual(["v-aa", "v-i", "v-a"]);
  });

  it("counts writing practice and resets everything", () => {
    let p = applyProgress(emptyProgress(), { type: "writing_practiced", symbolId: "c-ka" }, NOW);
    p = applyProgress(p, { type: "writing_practiced", symbolId: "c-ka" }, NOW);
    expect(p.writingPractice).toEqual({ "c-ka": 2 });
    expect(applyProgress(p, { type: "reset" }, NOW)).toEqual(emptyProgress());
  });
});

describe("store persistence", () => {
  it("persists to storage and reloads", () => {
    const storage = memoryStorage();
    const a = createProgressStore(storage, () => NOW);
    a.dispatch({ type: "set_learned", symbolId: "v-a", learned: true });
    expect(JSON.parse(storage.data[PROGRESS_STORAGE_KEY]!).learnedSymbols).toEqual(["v-a"]);
    const b = createProgressStore(storage, () => NOW);
    expect(b.getSnapshot().learnedSymbols).toEqual(["v-a"]);
    expect(b.getLoadStatus()).toBe("ok");
  });

  it("notifies subscribers and supports unsubscribe", () => {
    const store = createProgressStore(memoryStorage(), () => NOW);
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.dispatch({ type: "writing_practiced", symbolId: "c-ka" });
    off();
    store.dispatch({ type: "writing_practiced", symbolId: "c-ka" });
    expect(calls).toBe(1);
  });

  it("rewrites corrupted storage with a clean document", () => {
    const storage = memoryStorage({ [PROGRESS_STORAGE_KEY]: "{broken" });
    const store = createProgressStore(storage, () => NOW);
    expect(store.getLoadStatus()).toBe("reset_invalid");
    expect(JSON.parse(storage.data[PROGRESS_STORAGE_KEY]!)).toEqual(emptyProgress());
  });

  it("falls back to memory when storage throws", () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {},
    };
    const store = createProgressStore(throwing, () => NOW);
    expect(store.isPersistent()).toBe(false);
    store.dispatch({ type: "set_learned", symbolId: "v-a", learned: true });
    expect(store.getSnapshot().learnedSymbols).toEqual(["v-a"]);
  });
});

describe("integrity: impossible or malformed results are rejected (A01-001)", () => {
  const base = emptyProgress();
  const ignored = (action: Parameters<typeof applyProgress>[1]) => expect(applyProgress(base, action, NOW)).toBe(base);

  it("correct > total", () => ignored({ ...quiz({ lessonId: null }), correct: 6, total: 5, score: 120 }));
  it("score inconsistent with correct/total", () => ignored({ ...quiz(), score: 100 }));
  it("score out of range", () => ignored({ ...quiz({ correct: 10, mistakes: [] }), score: 101 }));
  it("negative or fractional counts", () => {
    ignored({ ...quiz({ lessonId: null }), correct: -1, score: -20 });
    ignored({ ...quiz({ lessonId: null }), total: 5.5 });
  });
  it("zero-question quiz", () => ignored({ ...quiz({ lessonId: null }), total: 0, correct: 0, score: 0, mistakes: [] }));
  it("unknown lesson id", () => ignored(quiz({ lessonId: "l99-made-up" })));
  it("lesson quiz with the wrong number of questions", () => ignored(quiz({ total: 3, correct: 3, mistakes: [] })));
  it("unknown exercise type", () => ignored({ ...quiz(), exerciseType: "hacked" }));
  it("mistake count does not match wrong answers", () => ignored(quiz({ correct: 8, mistakes: ["c-ka"] })));
  it("mistakes naming unknown symbols", () => ignored(quiz({ correct: 9, mistakes: ["nope"] })));
  it("empty id", () => ignored({ ...quiz(), id: "" }));

  it("duplicate submissions do not inflate progress", () => {
    const action = quiz({ id: "lesson:l03#0", correct: 7 });
    const once = applyProgress(base, action, NOW);
    const twice = applyProgress(once, action, NOW);
    expect(twice).toBe(once);
    expect(twice.quizResults).toHaveLength(1);
    expect(twice.mistakes["c-kha"]).toBe(3);
  });

  it("store ignores invalid actions without notifying or writing", () => {
    const storage = memoryStorage();
    const store = createProgressStore(storage, () => NOW);
    let calls = 0;
    store.subscribe(() => calls++);
    store.dispatch({ ...quiz(), score: 100 });
    expect(calls).toBe(0);
    expect(storage.data[PROGRESS_STORAGE_KEY]).toBeUndefined();
  });

  it("on load, invalid and duplicate quiz entries are dropped and reported as repaired", () => {
    const good = { id: "a", lessonId: null, type: "mixed", total: 4, correct: 3, score: 75, at: NOW.toISOString() };
    const doc = {
      ...emptyProgress(),
      quizResults: [
        good,
        { ...good }, // duplicate id
        { ...good, id: "b", correct: 9 }, // correct > total
        { ...good, id: "c", score: 99 }, // inconsistent score
        { ...good, id: "d", at: "yesterday" }, // bad timestamp
        { ...good, id: "e", type: "nope" },
      ],
    };
    const r = parseProgress(JSON.stringify(doc));
    expect(r.status).toBe("repaired");
    expect(r.progress.quizResults.map((q) => q.id)).toEqual(["a"]);
  });

  it("rejects a malformed updatedAt timestamp", () => {
    expect(parseProgress(JSON.stringify({ ...emptyProgress(), updatedAt: "not a date" })).status).toBe("reset_invalid");
  });

  it("replace only accepts documents that pass the strict schema", () => {
    const fake = { ...emptyProgress(), completedLessons: ["l01-simple-vowels"] }; // no passing result
    expect(applyProgress(base, { type: "replace", progress: fake }, NOW)).toBe(base);
  });
});
