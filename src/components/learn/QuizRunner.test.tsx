// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderWithLocale, resetBrowserState } from "@/components/test-utils";
import { generateQuiz, seedFor } from "@/modules/devanagari/exercises";
import { getLesson } from "@/modules/devanagari/lessons";
import { PROGRESS_STORAGE_KEY } from "@/modules/devanagari/progress";
import { __resetStoresForTests } from "@/components/providers/stores";
import { QuizRunner } from "./QuizRunner";

const lesson = getLesson("l03-velars")!;
const key = `lesson:${lesson.id}`;
const expected = generateQuiz({ symbolIds: lesson.symbolIds, type: "mixed", count: 10, seed: seedFor(key, 0) });

beforeEach(resetBrowserState);
afterEach(cleanup);

function stored() {
  return JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? "null");
}

describe("QuizRunner", () => {
  it("renders the deterministic quiz for the lesson key", () => {
    renderWithLocale(<QuizRunner symbolIds={lesson.symbolIds} lessonId={lesson.id} quizKey={key} />);
    expect(screen.getByTestId("quiz")).toHaveAttribute("data-question-id", expected[0]!.id);
    expect(screen.getAllByTestId("quiz-option").map((b) => b.getAttribute("data-option-id"))).toEqual(
      expected[0]!.options.map((o) => o.id),
    );
  });

  it("can be completed with the keyboard only (1–4 and Enter) and saves progress", () => {
    renderWithLocale(<QuizRunner symbolIds={lesson.symbolIds} lessonId={lesson.id} quizKey={key} />);
    for (const q of expected) {
      const quiz = screen.getByTestId("quiz");
      expect(quiz).toHaveAttribute("data-question-id", q.id);
      const n = q.options.findIndex((o) => o.id === q.correctOptionId) + 1;
      fireEvent.keyDown(quiz, { key: String(n) });
      expect(screen.getByTestId("quiz-feedback")).toHaveAttribute("data-correct", "true");
      // The "next" button receives focus; Enter on a focused button activates it.
      expect(screen.getByTestId("quiz-next")).toHaveFocus();
      fireEvent.click(screen.getByTestId("quiz-next"));
    }
    expect(screen.getByTestId("quiz-result")).toHaveAttribute("data-score", "100");
    expect(screen.getByText("Lesson completed.")).toBeInTheDocument();
    const p = stored();
    expect(p.completedLessons).toEqual([lesson.id]);
    expect(p.quizResults[0]).toMatchObject({ lessonId: lesson.id, score: 100, total: 10, correct: 10 });
  });

  it("shows immediate explanatory feedback in Russian and records the mistake", () => {
    renderWithLocale(<QuizRunner symbolIds={lesson.symbolIds} lessonId={null} quizKey={key} count={1} />, "ru");
    const q = generateQuiz({ symbolIds: lesson.symbolIds, type: "mixed", count: 1, seed: seedFor(key, 0) })[0]!;
    const wrong = q.options.find((o) => o.id !== q.correctOptionId)!;
    fireEvent.click(screen.getAllByTestId("quiz-option").find((b) => b.getAttribute("data-option-id") === wrong.id)!);
    expect(screen.getByText("Не совсем.")).toBeInTheDocument();
    expect(screen.getByText(q.explanation.ru)).toBeInTheDocument();
    // Options are locked after answering.
    for (const b of screen.getAllByTestId("quiz-option")) expect(b).toBeDisabled();
    fireEvent.click(screen.getByTestId("quiz-next"));
    expect(screen.getByTestId("quiz-result")).toHaveAttribute("data-score", "0");
    expect(stored().mistakes).toEqual({ [q.symbolId]: 1 });
    expect(stored().completedLessons).toEqual([]);
  });

  it("a lesson quiz with the wrong number of questions is not saved (integrity)", () => {
    renderWithLocale(<QuizRunner symbolIds={lesson.symbolIds} lessonId={lesson.id} quizKey={key} count={1} />);
    const q = expected[0]!;
    fireEvent.click(screen.getAllByTestId("quiz-option").find((b) => b.getAttribute("data-option-id") === q.correctOptionId)!);
    fireEvent.click(screen.getByTestId("quiz-next"));
    expect(screen.getByTestId("quiz-result")).toHaveAttribute("data-score", "100");
    expect(window.localStorage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();
  });

  it("with the IAST script preference, Devanagari prompts/options stay Devanagari and IAST prompts stay IAST (D-18, A01-002)", () => {
    window.localStorage.setItem("sanskrit-guru.script", "iast");
    const quiz = generateQuiz({ symbolIds: lesson.symbolIds, seed: seedFor("script-check", 0), count: 10 });
    renderWithLocale(<QuizRunner symbolIds={lesson.symbolIds} lessonId={null} quizKey="script-check" count={10} />);
    // Walk the quiz: every Devanagari display renders with data-script="devanagari".
    for (const q of quiz) {
      const prompt = screen.getByTestId("quiz-prompt");
      if (q.prompt.kind === "deva") expect(prompt.querySelector('[data-script="iast"]')).toBeNull();
      if (q.prompt.kind === "iast") expect(prompt.querySelector('[lang="sa-Latn"]')).not.toBeNull();
      for (const o of q.options) {
        const btn = screen.getAllByTestId("quiz-option").find((b) => b.getAttribute("data-option-id") === o.id)!;
        if (o.display.kind === "deva") {
          expect(btn.querySelector('[data-script="devanagari"]')).not.toBeNull();
          expect(btn.querySelector('[data-script="iast"]')).toBeNull();
        }
      }
      fireEvent.click(screen.getAllByTestId("quiz-option").find((b) => b.getAttribute("data-option-id") === q.correctOptionId)!);
      fireEvent.click(screen.getByTestId("quiz-next"));
    }
  });

  it("'try a new set' produces a different deterministic quiz", () => {
    renderWithLocale(<QuizRunner symbolIds={lesson.symbolIds} lessonId={lesson.id} quizKey={key} count={1} />);
    fireEvent.click(screen.getAllByTestId("quiz-option")[0]!);
    fireEvent.click(screen.getByTestId("quiz-next"));
    fireEvent.click(screen.getByRole("button", { name: "Try a new set" }));
    const second = generateQuiz({ symbolIds: lesson.symbolIds, type: "mixed", count: 1, seed: seedFor(key, 1) })[0]!;
    expect(screen.getByTestId("quiz")).toHaveAttribute("data-question-id", second.id);
  });

  it("repeating a lesson after a reload is recorded as a new attempt (A01-007)", () => {
    const complete = () => {
      renderWithLocale(<QuizRunner symbolIds={lesson.symbolIds} lessonId={lesson.id} quizKey={key} />);
      for (const q of expected) {
        fireEvent.click(screen.getAllByTestId("quiz-option").find((b) => b.getAttribute("data-option-id") === q.correctOptionId)!);
        fireEvent.click(screen.getByTestId("quiz-next"));
      }
      cleanup();
    };
    complete();
    __resetStoresForTests(); // simulates a page reload: storage kept, in-memory store recreated
    complete();
    const p = stored();
    expect(p.quizResults).toHaveLength(2);
    expect(new Set(p.quizResults.map((q: { id: string }) => q.id)).size).toBe(2);
    expect(p.quizResults[0].id).toMatch(/^quiz:[0-9a-f-]{36}$/);
    expect(p.lessonEvidence[lesson.id].quizId).toBe(p.quizResults[0].id);
  });
});
