/**
 * Regression tests for A01-007 (durable lesson evidence vs the 100-result cap,
 * export always re-importable) and A01-008 (one timestamp policy for load,
 * import and replace).
 */
import { describe, expect, it } from "vitest";
import { ALL_SYMBOLS } from "./alphabet";
import { createRng } from "./exercises";
import { LESSONS } from "./lessons";
import {
  CLOCK_SKEW_MS,
  EARLIEST_TIMESTAMP,
  MAX_QUIZ_RESULTS,
  applyProgress,
  checkTimestamp,
  emptyProgress,
  parseProgress,
  serializeProgress,
  type Progress,
  type ProgressAction,
} from "./progress";
import { EXPORT_FORMAT, exportProgress, parseImport } from "./progress-transfer";

const NOW = new Date("2026-12-15T12:00:00Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);

let seq = 0;
function quiz(lessonId: string | null, correct: number, id = `quiz:${++seq}`): ProgressAction {
  const total = lessonId === null ? 5 : 10;
  return {
    type: "quiz_completed",
    id,
    lessonId,
    exerciseType: "mixed",
    total,
    correct,
    score: Math.round((correct / total) * 100),
    mistakes: Array.from({ length: total - correct }, () => "c-ka"),
  };
}

const roundTrip = (p: Progress) => parseImport(exportProgress(p, NOW), NOW);

describe("A01-007: lesson completion survives the quiz-history cap", () => {
  it("a lesson passed long ago stays completed with its evidence after 120 newer quizzes", () => {
    let p = applyProgress(emptyProgress(), quiz("l01-simple-vowels", 9, "quiz:first"), NOW);
    for (let i = 0; i < 120; i++) p = applyProgress(p, quiz(null, 3), NOW);
    expect(p.quizResults).toHaveLength(MAX_QUIZ_RESULTS);
    expect(p.quizResults.some((q) => q.id === "quiz:first")).toBe(false);
    expect(p.completedLessons).toEqual(["l01-simple-vowels"]);
    expect(p.lessonEvidence["l01-simple-vowels"]).toEqual({ source: "quiz", quizId: "quiz:first", score: 90, completedAt: NOW.toISOString() });

    const r = roundTrip(p);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.progress).toEqual(p);
    // And survives a reload.
    expect(parseProgress(serializeProgress(p), NOW)).toEqual({ progress: p, status: "ok" });
  });

  it("every export can be imported again (random action sequences, 40 seeds)", () => {
    const symbols = ALL_SYMBOLS.map((s) => s.id);
    for (let seed = 1; seed <= 40; seed++) {
      const rng = createRng(seed);
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
      let p = emptyProgress();
      const steps = 50 + Math.floor(rng() * 250);
      for (let i = 0; i < steps; i++) {
        const r = rng();
        if (r < 0.45) {
          const lesson = rng() < 0.5 ? pick(LESSONS).id : null;
          const total = lesson ? 10 : 5;
          p = applyProgress(p, quiz(lesson, Math.floor(rng() * (total + 1)), `quiz:${seed}:${i}`), NOW);
        } else if (r < 0.6) p = applyProgress(p, { type: "set_learned", symbolId: pick(symbols), learned: rng() < 0.7 }, NOW);
        else if (r < 0.8) p = applyProgress(p, { type: "flashcard_reviewed", symbolId: pick(symbols), knew: rng() < 0.5 }, NOW);
        else if (r < 0.98) p = applyProgress(p, { type: "writing_practiced", symbolId: pick(symbols) }, NOW);
        else p = applyProgress(p, { type: "reset" }, NOW);
      }
      const back = roundTrip(p);
      expect(back.ok, `seed ${seed}: ${back.ok ? "" : back.details.join("; ")}`).toBe(true);
      if (back.ok) expect(back.progress).toEqual(p);
    }
  });

  it("re-taking a passed lesson keeps the first evidence; a failed retake does not remove it", () => {
    let p = applyProgress(emptyProgress(), quiz("l03-velars", 8, "quiz:a"), NOW);
    p = applyProgress(p, quiz("l03-velars", 2, "quiz:b"), NOW);
    p = applyProgress(p, quiz("l03-velars", 10, "quiz:c"), NOW);
    expect(p.completedLessons).toEqual(["l03-velars"]);
    expect(p.lessonEvidence["l03-velars"]).toMatchObject({ quizId: "quiz:a", score: 80 });
    expect(p.quizResults.map((q) => q.id)).toEqual(["quiz:a", "quiz:b", "quiz:c"]);
  });

  it("a new attempt with a new event id counts; replaying the same id does not", () => {
    let p = applyProgress(emptyProgress(), quiz("l03-velars", 5, "quiz:x"), NOW);
    const replay = applyProgress(p, quiz("l03-velars", 5, "quiz:x"), NOW);
    expect(replay).toBe(p);
    p = applyProgress(p, quiz("l03-velars", 5, "quiz:y"), NOW);
    expect(p.quizResults).toHaveLength(2);
    expect(p.mistakes["c-ka"]).toBe(10);
  });

  it("loads a version-1 document whose passing result was trimmed (migration keeps the lesson)", () => {
    const v1 = {
      version: 1,
      learnedSymbols: ["v-a"],
      completedLessons: ["l01-simple-vowels", "l03-velars"],
      quizResults: [{ id: "lesson:l03-velars#0", lessonId: "l03-velars", type: "mixed", total: 10, correct: 9, score: 90, at: "2026-12-01T10:00:00.000Z" }],
      mistakes: {},
      flashcards: {},
      writingPractice: {},
      updatedAt: "2026-12-01T10:00:00.000Z",
    };
    const r = parseProgress(JSON.stringify(v1), NOW);
    expect(r.status).toBe("migrated");
    expect(r.progress.version).toBe(2);
    expect(r.progress.completedLessons).toEqual(["l01-simple-vowels", "l03-velars"]);
    expect(r.progress.lessonEvidence).toEqual({
      "l01-simple-vowels": { source: "migrated_v1" },
      "l03-velars": { source: "quiz", quizId: "lesson:l03-velars#0", score: 90, completedAt: "2026-12-01T10:00:00.000Z" },
    });

    // The same document as a Stage 01.1 export file (formatVersion 1) is importable.
    const file = JSON.stringify({ format: EXPORT_FORMAT, formatVersion: 1, exportedAt: "2026-12-02T00:00:00.000Z", progress: v1 });
    const imp = parseImport(file, NOW);
    expect(imp.ok).toBe(true);
    if (imp.ok) expect(imp.progress).toEqual({ ...r.progress, updatedAt: v1.updatedAt });
  });

  it("rejects evidence that is inconsistent with the document", () => {
    let p = applyProgress(emptyProgress(), quiz("l03-velars", 9, "quiz:e"), NOW);
    const env = (progress: unknown) => JSON.stringify({ format: EXPORT_FORMAT, formatVersion: 2, exportedAt: NOW.toISOString(), progress });
    const bad = (progress: unknown) => {
      const r = parseImport(env(progress), NOW);
      return r.ok ? "ok" : r.error;
    };
    expect(bad({ ...p, lessonEvidence: {} })).toBe("invalid_progress"); // completion without evidence
    expect(bad({ ...p, completedLessons: [] })).toBe("invalid_progress"); // evidence without completion
    expect(bad({ ...p, lessonEvidence: { "l03-velars": { source: "quiz", quizId: "quiz:e", score: 100, completedAt: NOW.toISOString() } } })).toBe("invalid_progress");
    expect(bad({ ...p, lessonEvidence: { "l03-velars": { source: "quiz", quizId: "other", score: 70, completedAt: NOW.toISOString() } } })).toBe("invalid_progress"); // below pass
    expect(bad({ ...p, completedLessons: ["nope"], lessonEvidence: { nope: { source: "migrated_v1" } } })).toBe("invalid_progress");
    p = applyProgress(p, { type: "reset" }, NOW);
    expect(bad(p)).toBe("ok");
  });
});

describe("A01-008: one timestamp policy", () => {
  it("checkTimestamp", () => {
    expect(checkTimestamp(NOW.toISOString(), NOW)).toBeNull();
    expect(checkTimestamp(at(CLOCK_SKEW_MS).toISOString(), NOW)).toBeNull();
    expect(checkTimestamp(at(CLOCK_SKEW_MS + 1).toISOString(), NOW)).toBe("future");
    expect(checkTimestamp(EARLIEST_TIMESTAMP, NOW)).toBeNull();
    expect(checkTimestamp("2025-12-31T23:59:59.999Z", NOW)).toBe("too_old");
    expect(checkTimestamp("2026-12-15 12:00", NOW)).toBe("invalid");
    expect(checkTimestamp("2026-12-15T12:00:00", NOW)).toBe("invalid"); // no offset
    expect(checkTimestamp("2026-12-15T12:00:00+02:00", NOW)).toBeNull();
    expect(checkTimestamp(12345, NOW)).toBe("invalid");
  });

  const docWith = (stamp: string): Progress => {
    let p = applyProgress(emptyProgress(), quiz("l03-velars", 9, "quiz:t"), NOW);
    p = applyProgress(p, quiz(null, 4, "quiz:u"), NOW);
    return {
      ...p,
      quizResults: p.quizResults.map((q) => (q.id === "quiz:u" ? { ...q, at: stamp } : q)),
    };
  };

  it.each([
    ["within skew", at(CLOCK_SKEW_MS).toISOString(), true],
    ["beyond skew", at(CLOCK_SKEW_MS + 1000).toISOString(), false],
    ["too old", "2025-06-01T00:00:00.000Z", false],
  ])("load, import and replace agree: %s", (_name, stamp, accepted) => {
    const p = docWith(stamp);
    // Local load
    const loaded = parseProgress(serializeProgress(p), NOW);
    expect(loaded.progress.quizResults.some((q) => q.id === "quiz:u")).toBe(accepted);
    expect(loaded.status).toBe(accepted ? "ok" : "repaired");
    // Import
    const imp = parseImport(JSON.stringify({ format: EXPORT_FORMAT, formatVersion: 2, exportedAt: NOW.toISOString(), progress: p }), NOW);
    expect(imp.ok).toBe(accepted);
    // Replace
    const base = emptyProgress();
    expect(applyProgress(base, { type: "replace", progress: p }, NOW) !== base).toBe(accepted);
  });

  it("future evidence and future updatedAt are repaired on load", () => {
    const p = applyProgress(emptyProgress(), quiz("l03-velars", 9, "quiz:v"), NOW);
    const future = at(60 * 60 * 1000).toISOString();
    const tampered = {
      ...p,
      quizResults: [],
      updatedAt: future,
      lessonEvidence: { "l03-velars": { source: "quiz", quizId: "quiz:v", score: 90, completedAt: future } },
    };
    const r = parseProgress(JSON.stringify(tampered), NOW);
    expect(r.status).toBe("repaired");
    expect(r.progress.updatedAt).toBeNull();
    expect(r.progress.completedLessons).toEqual([]);
    expect(r.progress.lessonEvidence).toEqual({});
  });
});
