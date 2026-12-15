/**
 * Domain models. These mirror the SQL schema in supabase/migrations
 * (snake_case in SQL ↔ camelCase here). See docs/DATA_MODEL.md.
 */
import type { Locale } from "@/modules/i18n/config";
import type { MaterialOrigin, ReviewStatus } from "@/modules/content/provenance";
import type { ScriptId } from "@/modules/sanskrit/script";

export type UUID = string;
export type ISODateTime = string;

export interface Profile {
  id: UUID; // = auth.users.id
  displayName: string | null;
  uiLocale: Locale;
  preferredScript: ScriptId;
  createdAt: ISODateTime;
}

export type CefrLikeLevel = "foundation" | "beginner" | "intermediate" | "advanced";

export interface Course {
  id: UUID;
  slug: string;
  level: CefrLikeLevel;
  orderIndex: number;
  title: Record<Locale, string>;
}

export interface Lesson {
  id: UUID;
  courseId: UUID;
  slug: string;
  orderIndex: number;
  title: Record<Locale, string>;
  review: ReviewFields;
  published: boolean;
}

/** Review/provenance columns shared by all reviewable content (mirrors SQL). */
export interface ReviewFields {
  origin: Exclude<MaterialOrigin, "developer_fixture">;
  sourceId: UUID | null;
  authoredBy: UUID | null;
  revision: number;
  validationStatus: ReviewStatus;
  reviewedBy: UUID | null;
  reviewedAt: ISODateTime | null;
}

/** A Sanskrit string stored in both scripts. Devanagari is canonical. */
export interface SanskritText {
  devanagari: string;
  iast: string;
}

export interface VocabularyItem {
  id: UUID;
  lemma: SanskritText;
  gloss: Record<Locale, string>;
  partOfSpeech: string | null;
  review: ReviewFields;
}

export type ProgressState = "not_started" | "in_progress" | "completed";

export interface LessonProgress {
  userId: UUID;
  lessonId: UUID;
  state: ProgressState;
  score: number | null; // 0..100
  updatedAt: ISODateTime;
}

export interface XpEvent {
  id: UUID;
  userId: UUID;
  amount: number;
  reason: string;
  createdAt: ISODateTime;
}
