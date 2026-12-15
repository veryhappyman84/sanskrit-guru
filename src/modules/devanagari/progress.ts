/**
 * Local, versioned learning progress (D01.6). Stored in the browser only
 * (localStorage); no account, no cloud. Invalid or unknown data is never
 * trusted: it is validated, migrated or reset.
 */
import { z } from "@/modules/config/zod";
import { getSymbol } from "./alphabet";
import { LESSON_PASS_SCORE, getLesson } from "./lessons";

export const PROGRESS_STORAGE_KEY = "sanskrit-guru.progress";
export const PROGRESS_VERSION = 1;
const MAX_QUIZ_RESULTS = 100;
export const FLASHCARD_MAX_BOX = 5;

const quizResultSchema = z.object({
  id: z.string(),
  lessonId: z.string().nullable(),
  type: z.string(),
  total: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
  score: z.number().int().min(0).max(100),
  at: z.string(),
});

const progressSchemaV1 = z.object({
  version: z.literal(1),
  learnedSymbols: z.array(z.string()),
  completedLessons: z.array(z.string()),
  quizResults: z.array(quizResultSchema),
  mistakes: z.record(z.string(), z.number().int().positive()),
  flashcards: z.record(z.string(), z.object({ box: z.number().int().min(1).max(FLASHCARD_MAX_BOX), reviews: z.number().int().nonnegative() })),
  writingPractice: z.record(z.string(), z.number().int().positive()),
  updatedAt: z.string().nullable(),
});

export type Progress = z.infer<typeof progressSchemaV1>;
export type QuizResult = z.infer<typeof quizResultSchema>;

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

export type LoadStatus = "empty" | "ok" | "migrated" | "reset_invalid";

const knownSymbol = (id: string) => getSymbol(id) !== undefined;
const knownLesson = (id: string) => getLesson(id) !== undefined;
const filterKeys = <T,>(rec: Record<string, T>, keep: (k: string) => boolean) =>
  Object.fromEntries(Object.entries(rec).filter(([k]) => keep(k)));

/** Drop ids that no longer exist in the dataset (stable ids make this rare). */
function sanitize(p: Progress): Progress {
  return {
    ...p,
    learnedSymbols: [...new Set(p.learnedSymbols.filter(knownSymbol))],
    completedLessons: [...new Set(p.completedLessons.filter(knownLesson))],
    mistakes: filterKeys(p.mistakes, knownSymbol),
    flashcards: filterKeys(p.flashcards, knownSymbol),
    writingPractice: filterKeys(p.writingPractice, knownSymbol),
    quizResults: p.quizResults.slice(-MAX_QUIZ_RESULTS),
  };
}

export function parseProgress(raw: string | null): { progress: Progress; status: LoadStatus } {
  if (raw === null || raw === "") return { progress: emptyProgress(), status: "empty" };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { progress: emptyProgress(), status: "reset_invalid" };
  }
  const v1 = progressSchemaV1.safeParse(data);
  if (v1.success) return { progress: sanitize(v1.data), status: "ok" };
  const v0 = legacySchemaV0.safeParse(data);
  if (v0.success && !(typeof data === "object" && data !== null && "version" in data)) {
    return { progress: sanitize({ ...emptyProgress(), learnedSymbols: v0.data.learned }), status: "migrated" };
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
      mistakes: string[];
    }
  | { type: "flashcard_reviewed"; symbolId: string; knew: boolean }
  | { type: "writing_practiced"; symbolId: string }
  | { type: "reset" };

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
      const mistakes = { ...p.mistakes };
      for (const id of action.mistakes) if (knownSymbol(id)) mistakes[id] = (mistakes[id] ?? 0) + 1;
      const passed = action.lessonId !== null && knownLesson(action.lessonId) && action.score >= LESSON_PASS_SCORE;
      return {
        ...p,
        mistakes,
        completedLessons: passed ? [...new Set([...p.completedLessons, action.lessonId!])] : p.completedLessons,
        quizResults: [
          ...p.quizResults,
          {
            id: action.id,
            lessonId: action.lessonId,
            type: action.exerciseType,
            total: action.total,
            correct: action.correct,
            score: action.score,
            at,
          },
        ].slice(-MAX_QUIZ_RESULTS),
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
  if (loaded.status === "migrated" || loaded.status === "reset_invalid") write();

  return {
    getSnapshot: () => state,
    getLoadStatus: () => loaded.status,
    isPersistent: () => persistent,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch(action) {
      state = applyProgress(state, action, now());
      write();
      listeners.forEach((l) => l());
    },
  };
}
