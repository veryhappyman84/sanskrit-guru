/**
 * Local, versioned learning progress (D01.6, integrity rules A01-001).
 *
 * Stored in the browser only (localStorage); no account, no cloud. Data is
 * validated on every load and every update. Impossible or malformed quiz results
 * are rejected, and duplicate submissions do not count twice.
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
export const PROGRESS_VERSION = 1;
export const MAX_QUIZ_RESULTS = 100;
export const MAX_QUIZ_QUESTIONS = 50;
export const FLASHCARD_MAX_BOX = 5;
/** Tolerance for clock differences when checking that timestamps are not in the future. */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;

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

/** Document shape; quiz entries are validated one by one so a bad entry can be dropped on load. */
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

export type QuizResult = z.infer<typeof quizResultSchema>;
export type Progress = Omit<z.infer<typeof progressShapeV1>, "quizResults"> & { quizResults: QuizResult[] };

/**
 * Strict schema for complete documents (used for import): every id must exist,
 * no duplicates, every quiz entry valid, and each completed lesson must be backed
 * by a passing result for that lesson in the document.
 */
export const strictProgressSchema = z
  .strictObject({
    version: z.literal(1),
    learnedSymbols: z.array(z.string()),
    completedLessons: z.array(z.string()),
    quizResults: z.array(quizResultSchema).max(MAX_QUIZ_RESULTS),
    mistakes: countRecord,
    flashcards: z.record(z.string(), z.strictObject({ box: flashcardSchema.shape.box, reviews: flashcardSchema.shape.reviews })),
    writingPractice: countRecord,
    updatedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .superRefine((p, ctx) => {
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
    p.completedLessons.forEach((id, i) => {
      if (!knownLesson(id)) fail(`unknown lesson ${id}`, ["completedLessons", i]);
      else if (!p.quizResults.some((q) => q.lessonId === id && q.score >= LESSON_PASS_SCORE)) {
        fail(`lesson ${id} is marked complete without a passing quiz result`, ["completedLessons", i]);
      }
    });
  });

/** Shape written by early development builds (before versioning). Kept for the migration path. */
const legacySchemaV0 = z.object({ learned: z.array(z.string()) });

export function emptyProgress(): Progress {
  return {
    version: PROGRESS_VERSION,
    learnedSymbols: [],
    completedLessons: [],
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

/** Keep valid, unique quiz entries (first occurrence of an id wins). */
function validQuizResults(entries: readonly unknown[]): QuizResult[] {
  const seen = new Set<string>();
  const out: QuizResult[] = [];
  for (const e of entries) {
    const r = quizResultSchema.safeParse(e);
    if (!r.success || seen.has(r.data.id)) continue;
    seen.add(r.data.id);
    out.push(r.data);
  }
  return out.slice(-MAX_QUIZ_RESULTS);
}

export function parseProgress(raw: string | null): { progress: Progress; status: LoadStatus } {
  if (raw === null || raw === "") return { progress: emptyProgress(), status: "empty" };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { progress: emptyProgress(), status: "reset_invalid" };
  }
  const v1 = progressShapeV1.safeParse(data);
  if (v1.success) {
    const d = v1.data;
    const progress: Progress = {
      ...d,
      learnedSymbols: [...new Set(d.learnedSymbols.filter(knownSymbol))],
      completedLessons: [...new Set(d.completedLessons.filter(knownLesson))],
      mistakes: filterKeys(d.mistakes, knownSymbol),
      flashcards: filterKeys(d.flashcards, knownSymbol),
      writingPractice: filterKeys(d.writingPractice, knownSymbol),
      quizResults: validQuizResults(d.quizResults),
    };
    const changed =
      progress.quizResults.length !== d.quizResults.length ||
      progress.learnedSymbols.length !== d.learnedSymbols.length ||
      progress.completedLessons.length !== d.completedLessons.length ||
      Object.keys(progress.mistakes).length !== Object.keys(d.mistakes).length ||
      Object.keys(progress.flashcards).length !== Object.keys(d.flashcards).length ||
      Object.keys(progress.writingPractice).length !== Object.keys(d.writingPractice).length;
    return { progress, status: changed ? "repaired" : "ok" };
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
      const passed = action.lessonId !== null && action.score >= LESSON_PASS_SCORE;
      return {
        ...p,
        mistakes,
        completedLessons: passed ? [...new Set([...p.completedLessons, action.lessonId!])] : p.completedLessons,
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
      return parsed.success ? { ...parsed.data, updatedAt: at } : p;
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
  const loaded = parseProgress(raw);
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
