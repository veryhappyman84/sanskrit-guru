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

const quiz = (over: Partial<{ lessonId: string | null; score: number; mistakes: string[] }> = {}) => ({
  type: "quiz_completed" as const,
  id: "q1",
  lessonId: "l03-velars",
  exerciseType: "mixed",
  total: 10,
  correct: 9,
  score: 90,
  mistakes: ["c-kha"],
  ...over,
});

describe("versioned parsing (D01.6)", () => {
  it("empty storage → empty progress", () => {
    expect(parseProgress(null)).toEqual({ progress: emptyProgress(), status: "empty" });
  });

  it("round-trips a valid v1 document", () => {
    const p = applyProgress(emptyProgress(), { type: "set_learned", symbolId: "v-a", learned: true }, NOW);
    const back = parseProgress(serializeProgress(p));
    expect(back.status).toBe("ok");
    expect(back.progress).toEqual(p);
  });

  it("migrates the unversioned legacy shape", () => {
    const r = parseProgress(JSON.stringify({ learned: ["v-a", "c-ka", "gone"] }));
    expect(r.status).toBe("migrated");
    expect(r.progress.version).toBe(1);
    expect(r.progress.learnedSymbols).toEqual(["v-a", "c-ka"]);
  });

  it.each([["not json"], [JSON.stringify({ version: 2 })], [JSON.stringify({ version: 1, learnedSymbols: "x" })], [JSON.stringify([1, 2])]])(
    "resets invalid data: %s",
    (raw) => {
      expect(parseProgress(raw)).toEqual({ progress: emptyProgress(), status: "reset_invalid" });
    },
  );

  it("drops unknown symbol and lesson ids", () => {
    const doc = { ...emptyProgress(), learnedSymbols: ["v-a", "zz"], completedLessons: ["l01-simple-vowels", "x"], mistakes: { "c-ka": 2, bad: 1 } };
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
    const pass = applyProgress(emptyProgress(), quiz({ score: 80 }), NOW);
    expect(pass.completedLessons).toEqual(["l03-velars"]);
    const fail = applyProgress(emptyProgress(), quiz({ score: 79 }), NOW);
    expect(fail.completedLessons).toEqual([]);
    expect(applyProgress(emptyProgress(), quiz({ lessonId: null, score: 100 }), NOW).completedLessons).toEqual([]);
  });

  it("records quiz results and counts mistakes", () => {
    let p = applyProgress(emptyProgress(), quiz({ mistakes: ["c-kha", "c-kha", "c-ga"] }), NOW);
    p = applyProgress(p, quiz({ mistakes: ["c-ga"] }), NOW);
    expect(p.quizResults).toHaveLength(2);
    expect(p.quizResults[0]).toMatchObject({ lessonId: "l03-velars", score: 90, total: 10, correct: 9, at: NOW.toISOString() });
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
