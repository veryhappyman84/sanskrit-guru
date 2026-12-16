/**
 * Local, versioned learning progress (D01.6, integrity rules A01-001).
 *
 * Stored in the browser only (localStorage); no account, no cloud. Data is
 * validated on every load and every update. Impossible or malformed quiz results
 * are rejected, and duplicate submissions do not count twice.
 *
 * Version 2 (A01-007) adds durable lesson-completion evidence (`lessonEvidence`),
 * kept independently of the recent quiz history, which is capped at 100 entries.
 * Timestamps follow one policy everywhere (A01-008, see `checkTimestamp`).
 *
 * IMPORTANT: local progress is user-controlled data. It can be edited in the
 * browser, so it is NOT trusted evidence of achievement. Any future server-side
 * XP, certificate or ranking must be computed from server-verified events, never
 * from an uploaded or synced copy of this structure (docs/DEVANAGARI_ACADEMY.md).
 */
import { z } from "@/modules/config/zod";
import { getSymbol } from "./alphabet";
import { EXERCISE_TYPES } from "./exercises";
import { LESSON_PASS_SCORE, LESSON_QUIZ_QUESTIONS, getLesson } from "./lessons";

export const PROGRESS_STORAGE_KEY = "sanskrit-guru.progress";
export const PROGRESS_VERSION = 2;
export const MAX_QUIZ_RESULTS = 100;
export const MAX_QUIZ_QUESTIONS = 50;
export const FLASHCARD_MAX_BOX = 5;
/**
 * Timestamp policy (A01-008), the same for local load, import and (Stage 02) sync:
 * ISO 8601 with offset, not before EARLIEST_TIMESTAMP, and not later than
 * "now" plus CLOCK_SKEW_MS (device clocks drift; 5 minutes is tolerated).
 */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;
export const EARLIEST_TIMESTAMP = "2026-01-01T00:00:00.000Z";

export type TimestampIssue = "invalid" | "future" | "too_old";

export function checkTimestamp(iso: unknown, now: Date): TimestampIssue | null {
  if (typeof iso !== "string" || !z.iso.datetime({ offset: true }).safeParse(iso).success) return "invalid";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "invalid";
  if (t > now.getTime() + CLOCK_SKEW_MS) return "future";
  if (t < Date.parse(EARLIEST_TIMESTAMP)) return "too_old";
  return null;
}

const knownSymbol = (id: string) => getSymbol(id) !== undefined;
const knownLesson = (id: string) => getLesson(id) !== undefined;
export const QUIZ_TYPES: readonly string[] = ["mixed", ...EXERCISE_TYPES];

export const scoreFor = (correct: number, total: number) => (total === 0 ? 0 : Math.round((correct / total) * 100));

/** One stored quiz result. All cross-field rules are enforced here. */
export const quizResultSchema = z
  .object({
    id: z.string().min(1).max(200),
    lessonId: z.string().nullable(),
    type: z.string(),
    total: z.number().int().min(1).max(MAX_QUIZ_QUESTIONS),
    correct: z.number().int().min(0),
    score: z.number().int().min(0).max(100),
    at: z.iso.datetime({ offset: true }),
  })
  .superRefine((r, ctx) => {
    const fail = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
    if (r.correct > r.total) fail("correct must not exceed total", "correct");
    if (r.score !== scoreFor(r.correct, r.total)) fail("score does not match correct/total", "score");
    if (!QUIZ_TYPES.includes(r.type)) fail("unknown exercise type", "type");
    if (r.lessonId !== null) {
      if (!knownLesson(r.lessonId)) fail("unknown lesson", "lessonId");
      if (r.total !== LESSON_QUIZ_QUESTIONS) fail(`lesson quizzes have exactly ${LESSON_QUIZ_QUESTIONS} questions`, "total");
    }
  });

const flashcardSchema = z.object({
  box: z.number().int().min(1).max(FLASHCARD_MAX_BOX),
  reviews: z.number().int().nonnegative(),
});
const countRecord = z.record(z.string(), z.number().int().positive());

/**
 * Durable evidence that a lesson was completed (A01-007). It does not depend on the
 * quiz history, so trimming old quiz results never invalidates a completion.
 * "migrated_v1": completed in a version-1 document whose passing result had
 * already been trimmed; the completion is kept but carries no quiz details.
 */
export const lessonEvidenceSchema = z.discriminatedUnion("source", [
  z.strictObject({
    source: z.literal("quiz"),
    quizId: z.string().min(1).max(200),
    score: z.number().int().min(LESSON_PASS_SCORE).max(100),
    completedAt: z.iso.datetime({ offset: true }),
  }),
  z.strictObject({ source: z.literal("migrated_v1") }),
]);
export type LessonEvidence = z.infer<typeof lessonEvidenceSchema>;

/** Document shapes; entries are validated one by one so a bad entry can be dropped on load. */
const progressShapeV1 = z.object({
  version: z.literal(1),
  learnedSymbols: z.array(z.string()),
  completedLessons: z.array(z.string()),
  quizResults: z.array(z.unknown()),
  mistakes: countRecord,
  flashcards: z.record(z.string(), flashcardSchema),
  writingPractice: countRecord,
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
});

const progressShapeV2 = progressShapeV1.extend({
  version: z.literal(2),
  lessonEvidence: z.record(z.string(), z.unknown()),
});

export type QuizResult = z.infer<typeof quizResultSchema>;
export type Progress = Omit<z.infer<typeof progressShapeV2>, "quizResults" | "lessonEvidence"> & {
  quizResults: QuizResult[];
  lessonEvidence: Record<string, LessonEvidence>;
};

/**
 * Strict schema for complete version-2 documents (import, replace): every id must
 * exist, no duplicates, every entry valid, and the completed lessons are exactly the
 * lessons with completion evidence. Quiz history is NOT required to back a completion
 * (it is capped), but evidence that names a quiz still present in the history must
 * match it.
 */
const strictBaseFields = {
  learnedSymbols: z.array(z.string()),
  completedLessons: z.array(z.string()),
    quizResults: z.array(quizResultSchema).max(MAX_QUIZ_RESULTS),
    mistakes: countRecord,
    flashcards: z.record(z.string(), z.strictObject({ box: flashcardSchema.shape.box, reviews: flashcardSchema.shape.reviews })),
  writingPractice: countRecord,
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
};

function checkCommon(
  p: { learnedSymbols: string[]; completedLessons: string[]; quizResults: QuizResult[]; mistakes: Record<string, number>; flashcards: Record<string, unknown>; writingPractice: Record<string, number> },
  ctx: z.RefinementCtx,
) {
  const fail = (message: string, path: (string | number)[]) => ctx.addIssue({ code: "custom", message, path });
  const unique = (xs: string[], path: string) => {
    if (new Set(xs).size !== xs.length) fail("duplicate entries", [path]);
  };
  unique(p.learnedSymbols, "learnedSymbols");
  unique(p.completedLessons, "completedLessons");
  unique(p.quizResults.map((q) => q.id), "quizResults");
  p.learnedSymbols.forEach((id, i) => knownSymbol(id) || fail(`unknown symbol ${id}`, ["learnedSymbols", i]));
  for (const key of ["mistakes", "flashcards", "writingPractice"] as const) {
    for (const id of Object.keys(p[key])) if (!knownSymbol(id)) fail(`unknown symbol ${id}`, [key, id]);
  }
  p.completedLessons.forEach((id, i) => knownLesson(id) || fail(`unknown lesson ${id}`, ["completedLessons", i]));
}

export const strictProgressSchema = z
  .strictObject({ version: z.literal(2), ...strictBaseFields, lessonEvidence: z.record(z.string(), lessonEvidenceSchema) })
  .superRefine((p, ctx) => {
    checkCommon(p, ctx);
    const fail = (message: string, path: (string | number)[]) => ctx.addIssue({ code: "custom", message, path });
    const evidenceKeys = Object.keys(p.lessonEvidence);
    const completed = new Set(p.completedLessons);
    if (evidenceKeys.length !== completed.size || !evidenceKeys.every((k) => completed.has(k))) {
      fail("completed lessons must match lesson evidence exactly", ["lessonEvidence"]);
    }
    for (const [lessonId, ev] of Object.entries(p.lessonEvidence)) {
      if (ev.source !== "quiz") continue;
      const q = p.quizResults.find((r) => r.id === ev.quizId);
      if (q && (q.lessonId !== lessonId || q.score !== ev.score || q.at !== ev.completedAt)) {
        fail(`evidence for ${lessonId} does not match quiz ${ev.quizId}`, ["lessonEvidence", lessonId]);
      }
    }
  });

/**
 * Version-1 documents (import of older export files). Same rules, except that a
 * completed lesson does not need a passing result in the history: version 1 capped
 * the history at 100 results, so old completions could lose their result (A01-007).
 */
export const strictProgressSchemaV1 = z
  .strictObject({ version: z.literal(1), ...strictBaseFields })
  .superRefine((p, ctx) => checkCommon(p, ctx));

/** Upgrade a version-1 document: derive completion evidence from the history where possible. */
export function migrateV1(p: Omit<Progress, "version" | "lessonEvidence"> & { version: 1 }): Progress {
  const lessonEvidence: Record<string, LessonEvidence> = {};
  for (const lessonId of p.completedLessons) {
    const passing = p.quizResults.find((q) => q.lessonId === lessonId && q.score >= LESSON_PASS_SCORE);
    lessonEvidence[lessonId] = passing
      ? { source: "quiz", quizId: passing.id, score: passing.score, completedAt: passing.at }
      : { source: "migrated_v1" };
  }
  return { ...p, version: PROGRESS_VERSION, lessonEvidence };
}

/** Shape written by early development builds (before versioning). Kept for the migration path. */
const legacySchemaV0 = z.object({ learned: z.array(z.string()) });

export function emptyProgress(): Progress {
  return {
    version: PROGRESS_VERSION,
    learnedSymbols: [],
    completedLessons: [],
    lessonEvidence: {},
    quizResults: [],
    mistakes: {},
    flashcards: {},
    writingPractice: {},
    updatedAt: null,
  };
}

/** "repaired": the document was usable but invalid quiz entries or unknown ids were dropped. */
export type LoadStatus = "empty" | "ok" | "migrated" | "repaired" | "reset_invalid";

const filterKeys = <T,>(rec: Record<string, T>, keep: (k: string) => boolean) =>
  Object.fromEntries(Object.entries(rec).filter(([k]) => keep(k)));

/** Keep valid, unique quiz entries with acceptable timestamps (first occurrence of an id wins). */
function validQuizResults(entries: readonly unknown[], now: Date): QuizResult[] {
  const seen = new Set<string>();
  const out: QuizResult[] = [];
  for (const e of entries) {
    const r = quizResultSchema.safeParse(e);
    if (!r.success || seen.has(r.data.id) || checkTimestamp(r.data.at, now) !== null) continue;
    seen.add(r.data.id);
    out.push(r.data);
  }
  return out.slice(-MAX_QUIZ_RESULTS);
}

/** Keep valid evidence for known lessons with acceptable timestamps. */
function validEvidence(rec: Record<string, unknown>, now: Date): Record<string, LessonEvidence> {
  const out: Record<string, LessonEvidence> = {};
  for (const [lessonId, raw] of Object.entries(rec)) {
    const r = lessonEvidenceSchema.safeParse(raw);
    if (!r.success || !knownLesson(lessonId)) continue;
    if (r.data.source === "quiz" && checkTimestamp(r.data.completedAt, now) !== null) continue;
    out[lessonId] = r.data;
  }
  return out;
}

/**
 * Load a stored document. Never throws. Unknown ids, invalid entries and entries with
 * unacceptable timestamps (A01-008) are dropped and reported as "repaired". A
 * version-1 document is upgraded to version 2 ("migrated").
 */
export function parseProgress(raw: string | null, now: Date = new Date()): { progress: Progress; status: LoadStatus } {
  if (raw === null || raw === "") return { progress: emptyProgress(), status: "empty" };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { progress: emptyProgress(), status: "reset_invalid" };
  }

  const clean = (d: Omit<z.infer<typeof progressShapeV1>, "version">) => {
    const quizResults = validQuizResults(d.quizResults, now);
    const updatedAt = d.updatedAt !== null && checkTimestamp(d.updatedAt, now) === null ? d.updatedAt : null;
    const base = {
      learnedSymbols: [...new Set(d.learnedSymbols.filter(knownSymbol))],
      completedLessons: [...new Set(d.completedLessons.filter(knownLesson))],
      mistakes: filterKeys(d.mistakes, knownSymbol),
      flashcards: filterKeys(d.flashcards, knownSymbol),
      writingPractice: filterKeys(d.writingPractice, knownSymbol),
      quizResults,
      updatedAt,
    };
    const changed =
      quizResults.length !== d.quizResults.length ||
      updatedAt !== d.updatedAt ||
      base.learnedSymbols.length !== d.learnedSymbols.length ||
      base.completedLessons.length !== d.completedLessons.length ||
      Object.keys(base.mistakes).length !== Object.keys(d.mistakes).length ||
      Object.keys(base.flashcards).length !== Object.keys(d.flashcards).length ||
      Object.keys(base.writingPractice).length !== Object.keys(d.writingPractice).length;
    return { base, changed };
  };

  const v2 = progressShapeV2.safeParse(data);
  if (v2.success) {
    const { base, changed } = clean(v2.data);
    const evidence = validEvidence(v2.data.lessonEvidence, now);
    // Completed lessons are exactly the lessons with evidence.
    const completedLessons = base.completedLessons.filter((id) => id in evidence);
    for (const id of Object.keys(evidence)) if (!completedLessons.includes(id)) delete evidence[id];
    const progress: Progress = { ...base, version: PROGRESS_VERSION, completedLessons, lessonEvidence: evidence };
    const repaired =
      changed ||
      completedLessons.length !== v2.data.completedLessons.length ||
      Object.keys(evidence).length !== Object.keys(v2.data.lessonEvidence).length;
    return { progress, status: repaired ? "repaired" : "ok" };
  }

  const v1 = progressShapeV1.safeParse(data);
  if (v1.success) {
    // Evidence is derived from the history before it is cleaned, so nothing is lost.
    const evidenceSource = migrateV1({ ...v1.data, quizResults: validQuizResults(v1.data.quizResults, now) });
    const { base } = clean(v1.data);
    return { progress: { ...evidenceSource, ...base, version: PROGRESS_VERSION, lessonEvidence: evidenceSource.lessonEvidence }, status: "migrated" };
  }

  const v0 = legacySchemaV0.safeParse(data);
  if (v0.success && !(typeof data === "object" && data !== null && "version" in data)) {
    return {
      progress: { ...emptyProgress(), learnedSymbols: [...new Set(v0.data.learned.filter(knownSymbol))] },
      status: "migrated",
    };
  }
  return { progress: emptyProgress(), status: "reset_invalid" };
}

export function serializeProgress(p: Progress): string {
  return JSON.stringify(p);
}

// ---------------------------------------------------------------------------
// Actions (pure)
// ---------------------------------------------------------------------------
export type ProgressAction =
  | { type: "set_learned"; symbolId: string; learned: boolean }
  | {
      type: "quiz_completed";
      id: string;
      lessonId: string | null;
      exerciseType: string;
      total: number;
      correct: number;
      score: number;
      /** One entry per wrong answer (symbol ids, repeats allowed). */
      mistakes: string[];
    }
  | { type: "flashcard_reviewed"; symbolId: string; knew: boolean }
  | { type: "writing_practiced"; symbolId: string }
  /** Replace everything with a document that passed strictProgressSchema (import). */
  | { type: "replace"; progress: Progress }
  | { type: "reset" };

/**
 * Apply an action. Invalid actions are ignored (the same state object is returned),
 * which callers and tests can detect with identity comparison.
 */
export function applyProgress(p: Progress, action: ProgressAction, now: Date = new Date()): Progress {
  const at = now.toISOString();
  switch (action.type) {
    case "set_learned": {
      if (!knownSymbol(action.symbolId)) return p;
      const set = new Set(p.learnedSymbols);
      if (action.learned) set.add(action.symbolId);
      else set.delete(action.symbolId);
      return { ...p, learnedSymbols: [...set], updatedAt: at };
    }
    case "quiz_completed": {
      // Duplicate submission (double click, replayed event): count it once.
      if (p.quizResults.some((q) => q.id === action.id)) return p;
      const result = quizResultSchema.safeParse({
        id: action.id,
        lessonId: action.lessonId,
        type: action.exerciseType,
        total: action.total,
        correct: action.correct,
        score: action.score,
        at,
      });
      if (!result.success) return p;
      if (action.mistakes.length !== action.total - action.correct || !action.mistakes.every(knownSymbol)) return p;

      const mistakes = { ...p.mistakes };
      for (const id of action.mistakes) mistakes[id] = (mistakes[id] ?? 0) + 1;
      const lessonId = action.lessonId;
      const firstPass = lessonId !== null && action.score >= LESSON_PASS_SCORE && !(lessonId in p.lessonEvidence);
      return {
        ...p,
        mistakes,
        // The first passing result is kept as durable evidence (A01-007).
        completedLessons: firstPass ? [...p.completedLessons, lessonId] : p.completedLessons,
        lessonEvidence: firstPass
          ? { ...p.lessonEvidence, [lessonId]: { source: "quiz", quizId: action.id, score: action.score, completedAt: at } }
          : p.lessonEvidence,
        quizResults: [...p.quizResults, result.data].slice(-MAX_QUIZ_RESULTS),
        updatedAt: at,
      };
    }
    case "flashcard_reviewed": {
      if (!knownSymbol(action.symbolId)) return p;
      const prev = p.flashcards[action.symbolId] ?? { box: 1, reviews: 0 };
      const box = action.knew ? Math.min(FLASHCARD_MAX_BOX, prev.box + 1) : 1;
      return { ...p, flashcards: { ...p.flashcards, [action.symbolId]: { box, reviews: prev.reviews + 1 } }, updatedAt: at };
    }
    case "writing_practiced": {
      if (!knownSymbol(action.symbolId)) return p;
      return {
        ...p,
        writingPractice: { ...p.writingPractice, [action.symbolId]: (p.writingPractice[action.symbolId] ?? 0) + 1 },
        updatedAt: at,
      };
    }
    case "replace": {
      const parsed = strictProgressSchema.safeParse(action.progress);
      if (!parsed.success) return p;
      const stamps = [...parsed.data.quizResults.map((q) => q.at), ...Object.values(parsed.data.lessonEvidence).flatMap((e) => (e.source === "quiz" ? [e.completedAt] : []))];
      if (stamps.some((t) => checkTimestamp(t, now) !== null)) return p;
      return { ...parsed.data, updatedAt: at };
    }
    case "reset":
      return emptyProgress();
  }
}

// ---------------------------------------------------------------------------
// Flashcards (Leitner boxes)
// ---------------------------------------------------------------------------
/** Order cards for review: lowest box first, then never-reviewed, then dataset order. Deterministic. */
export function flashcardQueue(p: Progress, symbolIds: readonly string[]): string[] {
  return [...symbolIds]
    .map((id, index) => ({ id, index, box: p.flashcards[id]?.box ?? 0 }))
    .sort((a, b) => a.box - b.box || a.index - b.index)
    .map((x) => x.id);
}

/** Symbols with the most recorded mistakes, for repeat practice. */
export function topMistakes(p: Progress, limit = 12): string[] {
  return Object.entries(p.mistakes)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([id]) => id);
}

// ---------------------------------------------------------------------------
// Store over a Storage-like object (localStorage in the browser)
// ---------------------------------------------------------------------------
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ProgressStore {
  getSnapshot(): Progress;
  /** Status of the initial load (for user-facing notices). */
  getLoadStatus(): LoadStatus;
  /** False when storage threw (private mode, quota); progress then lives in memory only. */
  isPersistent(): boolean;
  subscribe(listener: () => void): () => void;
  dispatch(action: ProgressAction): void;
}

export function createProgressStore(storage: StorageLike | null, now: () => Date = () => new Date()): ProgressStore {
  let persistent = storage !== null;
  let raw: string | null = null;
  try {
    raw = storage?.getItem(PROGRESS_STORAGE_KEY) ?? null;
  } catch {
    persistent = false;
  }
  const loaded = parseProgress(raw, now());
  let state = loaded.progress;
  const listeners = new Set<() => void>();

  const write = () => {
    if (!storage || !persistent) return;
    try {
      storage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(state));
    } catch {
      persistent = false;
    }
  };
  if (loaded.status === "migrated" || loaded.status === "reset_invalid" || loaded.status === "repaired") write();

  return {
    getSnapshot: () => state,
    getLoadStatus: () => loaded.status,
    isPersistent: () => persistent,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch(action) {
      const next = applyProgress(state, action, now());
      if (next === state) return; // ignored (invalid or duplicate)
      state = next;
      write();
      listeners.forEach((l) => l());
    },
  };
}
