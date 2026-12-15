import type { Course, Lesson, LessonProgress, Profile, UUID, XpEvent } from "./models";

/**
 * Repository contracts. UI and domain code depend only on these interfaces;
 * the concrete backend (mock / Supabase) is chosen in ./index.ts.
 */
export interface ProfileRepository {
  get(userId: UUID): Promise<Profile | null>;
  upsert(profile: Profile): Promise<Profile>;
}

export interface CurriculumRepository {
  listCourses(): Promise<Course[]>;
  /** Only published lessons are returned to learners. */
  listPublishedLessons(courseId: UUID): Promise<Lesson[]>;
}

export interface ProgressRepository {
  getLessonProgress(userId: UUID, lessonId: UUID): Promise<LessonProgress | null>;
  saveLessonProgress(progress: LessonProgress): Promise<LessonProgress>;
  addXp(event: XpEvent): Promise<void>;
  totalXp(userId: UUID): Promise<number>;
}

export interface DataBackend {
  readonly kind: "mock" | "supabase";
  profiles: ProfileRepository;
  curriculum: CurriculumRepository;
  progress: ProgressRepository;
  /** Lightweight readiness probe for the health endpoint. */
  ping(): Promise<boolean>;
}
