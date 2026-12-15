/**
 * Progress export / import (A01-004). Entirely local: export builds a JSON file in
 * the browser, import reads a file chosen by the user. No network requests.
 *
 * Import never overwrites silently: parseImport() only validates and summarizes;
 * the UI shows a preview and asks for explicit confirmation before dispatching
 * a "replace" action (which validates again).
 */
import { z } from "@/modules/config/zod";
import { CLOCK_SKEW_MS, PROGRESS_VERSION, strictProgressSchema, type Progress } from "./progress";

export const EXPORT_FORMAT = "sanskrit-guru-progress";
export const EXPORT_FORMAT_VERSION = 1;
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

const isFuture = (iso: string, now: Date) => Date.parse(iso) > now.getTime() + CLOCK_SKEW_MS;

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
  if (env.data.formatVersion !== EXPORT_FORMAT_VERSION) return { ok: false, error: "unsupported_version", details: [String(env.data.formatVersion)] };
  const version = (env.data.progress as { version?: unknown } | null)?.version;
  if (version !== PROGRESS_VERSION) return { ok: false, error: "unsupported_version", details: [`progress.version=${String(version)}`] };

  const parsed = strictProgressSchema.safeParse(env.data.progress);
  if (!parsed.success) {
    return { ok: false, error: "invalid_progress", details: parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`) };
  }
  const p = parsed.data;
  const stamps = [env.data.exportedAt, p.updatedAt, ...p.quizResults.map((q) => q.at)].filter((s): s is string => s !== null);
  const future = stamps.filter((s) => isFuture(s, now));
  if (future.length > 0) return { ok: false, error: "future_timestamp", details: future.slice(0, 3) };

  return { ok: true, progress: p, summary: summarize(p), exportedAt: env.data.exportedAt };
}
