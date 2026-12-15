import type { Course, Lesson, LessonProgress, Profile, XpEvent } from "./models";
import type { DataBackend } from "./repositories";

export interface MockSeed {
  courses?: Course[];
  lessons?: Lesson[];
  profiles?: Profile[];
}

/** In-memory backend for local development and tests. Data lives only in this process. */
export function createMockBackend(seed: MockSeed = {}): DataBackend {
  const courses = [...(seed.courses ?? [])];
  const lessons = [...(seed.lessons ?? [])];
  const profiles = new Map((seed.profiles ?? []).map((p) => [p.id, p]));
  const progress = new Map<string, LessonProgress>();
  const xp: XpEvent[] = [];

  const key = (userId: string, lessonId: string) => `${userId}:${lessonId}`;

  return {
    kind: "mock",
    profiles: {
      async get(userId) {
        return profiles.get(userId) ?? null;
      },
      async upsert(profile) {
        profiles.set(profile.id, profile);
        return profile;
      },
    },
    curriculum: {
      async listCourses() {
        return [...courses].sort((a, b) => a.orderIndex - b.orderIndex);
      },
      async listPublishedLessons(courseId) {
        return lessons
          // Mirrors SQL: only published AND verified lessons are visible to learners.
          .filter(
            (l) => l.courseId === courseId && l.published && l.review.validationStatus === "verified",
          )
          .sort((a, b) => a.orderIndex - b.orderIndex);
      },
    },
    progress: {
      async getLessonProgress(userId, lessonId) {
        return progress.get(key(userId, lessonId)) ?? null;
      },
      async saveLessonProgress(p) {
        if (p.score !== null && (p.score < 0 || p.score > 100)) {
          throw new RangeError("score must be between 0 and 100");
        }
        progress.set(key(p.userId, p.lessonId), p);
        return p;
      },
      async addXp(event) {
        if (!Number.isInteger(event.amount) || event.amount <= 0) {
          throw new RangeError("xp amount must be a positive integer");
        }
        xp.push(event);
      },
      async totalXp(userId) {
        return xp.filter((e) => e.userId === userId).reduce((s, e) => s + e.amount, 0);
      },
    },
    async ping() {
      return true;
    },
  };
}
