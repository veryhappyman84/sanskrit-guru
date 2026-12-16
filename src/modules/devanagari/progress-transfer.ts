/**
 * Progress export / import (A01-004). Entirely local: export builds a JSON file in
 * the browser, import reads a file chosen by the user. No network requests.
 *
 * Import never overwrites silently: parseImport() only validates and summarizes;
 * the UI shows a preview and asks for explicit confirmation before dispatching
 * a "replace" action (which validates again).
 */
import { z } from "@/modules/config/zod";
import { checkTimestamp, migrateV1, strictProgressSchema, strictProgressSchemaV1, type Progress } from "./progress";

export const EXPORT_FORMAT = "sanskrit-guru-progress";
/**
 * 2: progress version 2 (durable lesson evidence, A01-007).
 * 1: progress version 1; still accepted and upgraded on import, so every file this
 *    app has ever exported can be imported again.
 */
export const EXPORT_FORMAT_VERSION = 2;
export const SUPPORTED_FORMAT_VERSIONS: Record<number, number> = { 1: 1, 2: 2 }; // formatVersion -> progress.version
export const MAX_IMPORT_BYTES = 512 * 1024;

const envelopeSchema = z.strictObject({
  format: z.literal(EXPORT_FORMAT),
  formatVersion: z.number().int(),
  exportedAt: z.iso.datetime({ offset: true }),
  progress: z.unknown(),
});

export interface ProgressSummary {
  learnedSymbols: number;
  completedLessons: number;
  quizResults: number;
  flashcards: number;
  updatedAt: string | null;
}

export function summarize(p: Progress): ProgressSummary {
  return {
    learnedSymbols: p.learnedSymbols.length,
    completedLessons: p.completedLessons.length,
    quizResults: p.quizResults.length,
    flashcards: Object.keys(p.flashcards).length,
    updatedAt: p.updatedAt,
  };
}

export function exportProgress(p: Progress, now: Date = new Date()): string {
  return JSON.stringify(
    { format: EXPORT_FORMAT, formatVersion: EXPORT_FORMAT_VERSION, exportedAt: now.toISOString(), progress: p },
    null,
    2,
  );
}

export function exportFileName(now: Date = new Date()): string {
  return `sanskrit-guru-progress-${now.toISOString().slice(0, 10)}.json`;
}

export type ImportError =
  | "too_large"
  | "not_json"
  | "wrong_format"
  | "unsupported_version"
  | "invalid_progress"
  | "future_timestamp";

export type ImportResult =
  | { ok: true; progress: Progress; summary: ProgressSummary; exportedAt: string }
  | { ok: false; error: ImportError; details: string[] };

/** Validate an export file. Rejects anything malformed, incompatible or impossible. */
export function parseImport(text: string, now: Date = new Date()): ImportResult {
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) return { ok: false, error: "too_large", details: [] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "not_json", details: [] };
  }
  const env = envelopeSchema.safeParse(data);
  if (!env.success) return { ok: false, error: "wrong_format", details: env.error.issues.map((i) => i.path.join(".") || i.message) };
  const expected = SUPPORTED_FORMAT_VERSIONS[env.data.formatVersion];
  if (expected === undefined) return { ok: false, error: "unsupported_version", details: [String(env.data.formatVersion)] };
  const version = (env.data.progress as { version?: unknown } | null)?.version;
  if (version !== expected) return { ok: false, error: "unsupported_version", details: [`progress.version=${String(version)}`] };

  // Future dates are reported as such, before any structural check (A01-008).
  const raw = env.data.progress as { updatedAt?: unknown; quizResults?: unknown; lessonEvidence?: unknown };
  const rawStamps: unknown[] = [env.data.exportedAt, raw.updatedAt];
  if (Array.isArray(raw.quizResults)) rawStamps.push(...raw.quizResults.map((q) => (q as { at?: unknown } | null)?.at));
  if (raw.lessonEvidence && typeof raw.lessonEvidence === "object") {
    rawStamps.push(...Object.values(raw.lessonEvidence).map((e) => (e as { completedAt?: unknown } | null)?.completedAt));
  }
  const rawFuture = rawStamps.filter((t): t is string => typeof t === "string" && checkTimestamp(t, now) === "future");
  if (rawFuture.length > 0) return { ok: false, error: "future_timestamp", details: rawFuture.slice(0, 3) };

  const issues = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
    e.issues.slice(0, 10).map((i) => `${i.path.map(String).join(".")}: ${i.message}`);
  let p: Progress;
  if (expected === 1) {
    const parsed = strictProgressSchemaV1.safeParse(env.data.progress);
    if (!parsed.success) return { ok: false, error: "invalid_progress", details: issues(parsed.error) };
    p = migrateV1(parsed.data);
  } else {
    const parsed = strictProgressSchema.safeParse(env.data.progress);
    if (!parsed.success) return { ok: false, error: "invalid_progress", details: issues(parsed.error) };
    p = parsed.data;
  }

  // One timestamp policy for load, import and sync (A01-008).
  const stamps = [
    env.data.exportedAt,
    p.updatedAt,
    ...p.quizResults.map((q) => q.at),
    ...Object.values(p.lessonEvidence).flatMap((e) => (e.source === "quiz" ? [e.completedAt] : [])),
  ].filter((s): s is string => s !== null);
  const checked = stamps.map((t) => [t, checkTimestamp(t, now)] as const);
  const future = checked.filter(([, i]) => i === "future").map(([t]) => t);
  if (future.length > 0) return { ok: false, error: "future_timestamp", details: future.slice(0, 3) };
  const bad = checked.filter(([, i]) => i !== null).map(([t, i]) => `${t}: ${i}`);
  if (bad.length > 0) return { ok: false, error: "invalid_progress", details: bad.slice(0, 3) };

  return { ok: true, progress: p, summary: summarize(p), exportedAt: env.data.exportedAt };
}
