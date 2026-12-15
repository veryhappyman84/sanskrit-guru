import { describe, expect, it } from "vitest";
import { createDataBackend, createMockBackend, type Course, type Lesson } from "./index";

const course: Course = {
  id: "c1",
  slug: "devanagari-foundations",
  level: "foundation",
  orderIndex: 1,
  title: { en: "Devanagari foundations", ru: "Основы деванагари" },
};

const lesson = (id: string, orderIndex: number, published: boolean): Lesson => ({
  id,
  courseId: "c1",
  slug: id,
  orderIndex,
  title: { en: id, ru: id },
  review: {
    origin: "project_original",
    sourceId: null,
    authoredBy: "author-1",
    revision: 1,
    validationStatus: published ? "verified" : "unverified",
    reviewedBy: published ? "reviewer-1" : null,
    reviewedAt: published ? "2026-01-01T00:00:00Z" : null,
  },
  published,
});

describe("mock data backend", () => {
  it("returns only published lessons in order", async () => {
    const db = createMockBackend({
      courses: [course],
      lessons: [lesson("l2", 2, true), lesson("l1", 1, true), lesson("draft", 3, false)],
    });
    const lessons = await db.curriculum.listPublishedLessons("c1");
    expect(lessons.map((l) => l.id)).toEqual(["l1", "l2"]);
  });

  it("stores and reads lesson progress", async () => {
    const db = createMockBackend();
    const p = { userId: "u1", lessonId: "l1", state: "completed" as const, score: 90, updatedAt: "2026-01-01T00:00:00Z" };
    await db.progress.saveLessonProgress(p);
    expect(await db.progress.getLessonProgress("u1", "l1")).toEqual(p);
    expect(await db.progress.getLessonProgress("u2", "l1")).toBeNull();
  });

  it("validates score range and XP amounts", async () => {
    const db = createMockBackend();
    await expect(
      db.progress.saveLessonProgress({ userId: "u", lessonId: "l", state: "completed", score: 101, updatedAt: "" }),
    ).rejects.toThrow(RangeError);
    await expect(db.progress.addXp({ id: "x", userId: "u", amount: 0, reason: "t", createdAt: "" })).rejects.toThrow(RangeError);
  });

  it("sums XP per user", async () => {
    const db = createMockBackend();
    await db.progress.addXp({ id: "1", userId: "u1", amount: 10, reason: "lesson", createdAt: "" });
    await db.progress.addXp({ id: "2", userId: "u1", amount: 5, reason: "streak", createdAt: "" });
    await db.progress.addXp({ id: "3", userId: "u2", amount: 7, reason: "lesson", createdAt: "" });
    expect(await db.progress.totalXp("u1")).toBe(15);
  });

  it("selects mock backend and refuses unimplemented supabase", async () => {
    expect(createDataBackend({ DATA_BACKEND: "mock" }).kind).toBe("mock");
    expect(() => createDataBackend({ DATA_BACKEND: "supabase" })).toThrow(/not implemented in Stage 00/);
  });
});
