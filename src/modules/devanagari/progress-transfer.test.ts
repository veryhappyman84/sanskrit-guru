import { describe, expect, it } from "vitest";
import { applyProgress, emptyProgress, type Progress } from "./progress";
import { EXPORT_FORMAT, MAX_IMPORT_BYTES, exportFileName, exportProgress, parseImport } from "./progress-transfer";

const NOW = new Date("2026-12-15T12:00:00Z");

function sample(): Progress {
  let p = emptyProgress();
  p = applyProgress(p, { type: "set_learned", symbolId: "v-a", learned: true }, NOW);
  p = applyProgress(
    p,
    { type: "quiz_completed", id: "lesson:l01#0", lessonId: "l01-simple-vowels", exerciseType: "mixed", total: 10, correct: 9, score: 90, mistakes: ["v-ii"] },
    NOW,
  );
  p = applyProgress(p, { type: "flashcard_reviewed", symbolId: "c-ka", knew: true }, NOW);
  return p;
}

const envelope = (progress: unknown, over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: EXPORT_FORMAT, formatVersion: 2, exportedAt: NOW.toISOString(), progress, ...over });

describe("export (A01-004)", () => {
  it("round-trips exactly", () => {
    const p = sample();
    const r = parseImport(exportProgress(p, NOW), NOW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.progress).toEqual(p);
      expect(r.summary).toEqual({ learnedSymbols: 1, completedLessons: 1, quizResults: 1, flashcards: 1, updatedAt: NOW.toISOString() });
      expect(r.exportedAt).toBe(NOW.toISOString());
    }
  });

  it("uses a versioned envelope and a dated file name", () => {
    const doc = JSON.parse(exportProgress(sample(), NOW));
    expect(Object.keys(doc)).toEqual(["format", "formatVersion", "exportedAt", "progress"]);
    expect(doc.format).toBe("sanskrit-guru-progress");
    expect(doc.formatVersion).toBe(2);
    expect(doc.progress.version).toBe(2);
    expect(exportFileName(NOW)).toBe("sanskrit-guru-progress-2026-12-15.json");
  });
});

describe("import rejects malformed or incompatible files", () => {
  const err = (text: string) => {
    const r = parseImport(text, NOW);
    expect(r.ok).toBe(false);
    return r.ok ? null : r.error;
  };

  it("not JSON", () => expect(err("{oops")).toBe("not_json"));
  it("too large", () => expect(err(" ".repeat(MAX_IMPORT_BYTES + 1))).toBe("too_large"));
  it("plain progress without the envelope", () => expect(err(JSON.stringify(sample()))).toBe("wrong_format"));
  it("wrong format name", () => expect(err(envelope(sample(), { format: "other-app" }))).toBe("wrong_format"));
  it("unknown envelope fields", () => expect(err(envelope(sample(), { extra: 1 }))).toBe("wrong_format"));
  it("unsupported format version", () => expect(err(envelope(sample(), { formatVersion: 3 }))).toBe("unsupported_version"));
  it("format version 1 with a version-2 payload", () => expect(err(envelope(sample(), { formatVersion: 1 }))).toBe("unsupported_version"));
  it("unsupported progress version", () => expect(err(envelope({ ...sample(), version: 7 }))).toBe("unsupported_version"));
  it("unknown fields inside progress", () => expect(err(envelope({ ...sample(), xp: 9999 }))).toBe("invalid_progress"));
  it("unknown symbol ids", () => expect(err(envelope({ ...sample(), learnedSymbols: ["v-a", "zz"] }))).toBe("invalid_progress"));
  it("duplicate learned symbols", () => expect(err(envelope({ ...sample(), learnedSymbols: ["v-a", "v-a"] }))).toBe("invalid_progress"));
  it("impossible quiz result", () => {
    const p = sample();
    expect(err(envelope({ ...p, quizResults: [{ ...p.quizResults[0], correct: 11 }] }))).toBe("invalid_progress");
  });
  it("inconsistent score", () => {
    const p = sample();
    expect(err(envelope({ ...p, quizResults: [{ ...p.quizResults[0], score: 100 }] }))).toBe("invalid_progress");
  });
  it("duplicate quiz ids", () => {
    const p = sample();
    expect(err(envelope({ ...p, quizResults: [p.quizResults[0], p.quizResults[0]] }))).toBe("invalid_progress");
  });
  it("completed lesson without completion evidence", () => {
    expect(err(envelope({ ...emptyProgress(), completedLessons: ["l05-retroflexes"] }))).toBe("invalid_progress");
  });
  it("flashcard box out of range", () => {
    expect(err(envelope({ ...sample(), flashcards: { "c-ka": { box: 9, reviews: 1 } } }))).toBe("invalid_progress");
  });
  it("timestamps in the future", () => {
    const p = sample();
    const future = "2027-06-01T00:00:00.000Z";
    expect(err(envelope({ ...p, quizResults: [{ ...p.quizResults[0], at: future }] }))).toBe("future_timestamp");
    expect(err(envelope(p, { exportedAt: future }))).toBe("future_timestamp");
  });
  it("reports details for invalid progress", () => {
    const r = parseImport(envelope({ ...sample(), learnedSymbols: ["zz"] }), NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.details.join(" ")).toContain("unknown symbol zz");
  });
});

describe("import does not overwrite by itself", () => {
  it("parseImport is pure; replacing requires an explicit action", () => {
    const current = applyProgress(emptyProgress(), { type: "set_learned", symbolId: "d-1", learned: true }, NOW);
    const r = parseImport(exportProgress(sample(), NOW), NOW);
    expect(current.learnedSymbols).toEqual(["d-1"]);
    if (!r.ok) throw new Error("expected ok");
    const replaced = applyProgress(current, { type: "replace", progress: r.progress }, NOW);
    expect(replaced.learnedSymbols).toEqual(["v-a"]);
  });
});
