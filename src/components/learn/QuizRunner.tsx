"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useDict, useLocale } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";
import { SanskritText } from "@/components/sanskrit/SanskritText";
import { LESSON_PASS_SCORE } from "@/modules/devanagari/lessons";
import {
  generateQuiz,
  gradeAnswer,
  scoreQuiz,
  seedFor,
  type Display,
  type ExerciseType,
  type Grade,
  type Question,
} from "@/modules/devanagari/exercises";
import { format } from "@/modules/i18n";

function DisplayView({ d, big = false }: { d: Display; big?: boolean }) {
  const locale = useLocale();
  if (d.kind === "label") return <span>{d.text[locale]}</span>;
  if (d.kind === "iast")
    return (
      <span lang="sa-Latn" className={`font-iast ${big ? "text-5xl" : "text-xl"}`}>
        {d.text}
      </span>
    );
  // Quizzes test reading Devanagari, so Devanagari is always shown here regardless of the script preference.
  return <SanskritText deva={d.text} iast={d.iast} className={big ? "text-7xl leading-tight" : "text-3xl leading-tight"} force="devanagari" />;
}

interface Props {
  symbolIds: readonly string[];
  type?: ExerciseType | "mixed";
  count?: number;
  /** Lesson this quiz completes, or null for free practice. */
  lessonId: string | null;
  /** Stable key for seeding (lesson id, practice selection). */
  quizKey: string;
}

/** Random event id; crypto.randomUUID is available in all supported browsers (secure context). */
function newEventId(): string {
  return `quiz:${globalThis.crypto.randomUUID()}`;
}

export function QuizRunner({ symbolIds, type = "mixed", count = 10, lessonId, quizKey }: Props) {
  const dict = useDict();
  const locale = useLocale();
  const [, dispatch] = useProgress();
  const [attempt, setAttempt] = useState(0);
  // A unique id per attempt (A01-007/A01-009): repeated dispatches of the same attempt
  // are deduplicated, while a new attempt, also after a reload, always counts.
  // Created on first completion (not during render: prerendering forbids random values).
  const eventIdRef = useRef<string | null>(null);
  const questions = useMemo<Question[]>(
    () => generateQuiz({ symbolIds, type, count, seed: seedFor(quizKey, attempt) }),
    [symbolIds, type, count, quizKey, attempt],
  );
  const [index, setIndex] = useState(0);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const q = questions[index];
  const grade = chosen && q ? gradeAnswer(q, chosen) : null;
  const result = finished ? scoreQuiz(grades) : null;

  const choose = (optionId: string) => {
    if (!q || chosen) return;
    setChosen(optionId);
    setGrades((g) => [...g, gradeAnswer(q, optionId)]);
  };

  const advance = () => {
    if (!chosen) return;
    if (index + 1 < questions.length) {
      setIndex(index + 1);
      setChosen(null);
    } else {
      const score = scoreQuiz(grades);
      dispatch({
        type: "quiz_completed",
        id: (eventIdRef.current ??= newEventId()),
        lessonId,
        exerciseType: type,
        total: score.total,
        correct: score.correct,
        score: score.score,
        mistakes: score.mistakes,
      });
      setFinished(true);
    }
  };

  const restart = () => {
    setAttempt((a) => a + 1);
    eventIdRef.current = null;
    setIndex(0);
    setGrades([]);
    setChosen(null);
    setFinished(false);
  };

  useEffect(() => {
    if (chosen) nextRef.current?.focus();
  }, [chosen]);

  // After moving to the next question, keep keyboard focus inside the quiz.
  const interacted = useRef(false);
  useEffect(() => {
    if (interacted.current) rootRef.current?.focus();
    interacted.current = true;
  }, [index, attempt]);

  // Keyboard: 1–4 choose, Enter continues (only while focus is inside the quiz).
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (finished || !q) return;
    const n = Number(e.key);
    if (!chosen && n >= 1 && n <= q.options.length) {
      e.preventDefault();
      choose(q.options[n - 1]!.id);
    } else if (chosen && e.key === "Enter" && e.target === rootRef.current) {
      e.preventDefault();
      advance();
    }
  };

  if (questions.length === 0) {
    return <p className="text-parchment">{dict.quiz.empty}</p>;
  }

  if (result) {
    const passed = lessonId !== null && result.score >= LESSON_PASS_SCORE;
    return (
      <div className="rounded-lg border border-line bg-panel/60 p-6" data-testid="quiz-result" data-score={result.score}>
        <h3 className="text-lg font-semibold text-gold">{dict.quiz.resultTitle}</h3>
        <p className="mt-2 text-2xl" aria-live="polite">
          {format(dict.quiz.score, { correct: result.correct, total: result.total, score: result.score })}
        </p>
        {lessonId !== null && (
          <p className={`mt-2 ${passed ? "text-ok" : "text-parchment"}`}>
            {passed ? dict.quiz.passed : format(dict.quiz.notPassed, { pass: LESSON_PASS_SCORE })}
          </p>
        )}
        <button type="button" onClick={restart} className="mt-5 rounded-full bg-gold px-5 py-2 font-semibold text-night hover:bg-ivory">
          {dict.quiz.again}
        </button>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="rounded-lg border border-line bg-panel/60 p-5 outline-none sm:p-6"
      data-testid="quiz"
      data-question-id={q!.id}
      data-question-type={q!.type}
    >
      <div className="flex items-center justify-between text-xs text-parchment">
        <span>{format(dict.quiz.progress, { n: index + 1, total: questions.length })}</span>
        <span className="hidden sm:inline">{dict.quiz.keyboardHint}</span>
      </div>
      <div className="mt-1 h-0.5 bg-line" aria-hidden="true">
        <div className="h-full bg-gold" style={{ width: `${((index + (chosen ? 1 : 0)) / questions.length) * 100}%` }} />
      </div>

      <p className="mt-5 text-parchment" id="quiz-prompt">
        {dict.quiz.prompts[q!.type]}
      </p>
      <div className="my-6 flex min-h-24 items-center justify-center text-center" data-testid="quiz-prompt">
        <DisplayView d={q!.prompt} big />
      </div>

      <ul className="grid grid-cols-2 gap-2" aria-labelledby="quiz-prompt">
        {q!.options.map((o, i) => {
          const isCorrect = chosen !== null && o.id === q!.correctOptionId;
          const isWrongPick = chosen === o.id && o.id !== q!.correctOptionId;
          return (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => choose(o.id)}
                disabled={chosen !== null}
                data-testid="quiz-option"
                data-option-id={o.id}
                aria-describedby={chosen ? "quiz-feedback" : undefined}
                className={`flex min-h-16 w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors ${
                  isCorrect
                    ? "border-ok bg-ok/10"
                    : isWrongPick
                      ? "border-err bg-err/10"
                      : "border-line hover:border-gold disabled:hover:border-line"
                }`}
              >
                <span className="text-xs text-parchment" aria-hidden="true">
                  {i + 1}
                </span>
                <DisplayView d={o.display} />
                {isCorrect && <span className="sr-only">({dict.quiz.correct})</span>}
              </button>
            </li>
          );
        })}
      </ul>

      <div aria-live="polite" id="quiz-feedback" className="min-h-6">
        {grade && (
          <div className="mt-5" data-testid="quiz-feedback" data-correct={grade.correct}>
            <p className={grade.correct ? "font-semibold text-ok" : "font-semibold text-err"}>
              {grade.correct ? dict.quiz.correct : dict.quiz.incorrect}
            </p>
            <p className="mt-1 text-parchment">{q!.explanation[locale]}</p>
          </div>
        )}
      </div>

      {chosen && (
        <button
          ref={nextRef}
          type="button"
          onClick={advance}
          data-testid="quiz-next"
          className="mt-5 rounded-full bg-gold px-5 py-2 font-semibold text-night hover:bg-ivory"
        >
          {index + 1 < questions.length ? dict.quiz.next : dict.quiz.finish}
        </button>
      )}
    </div>
  );
}
