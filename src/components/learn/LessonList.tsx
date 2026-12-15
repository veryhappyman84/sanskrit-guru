"use client";

import Link from "next/link";
import { useDict, useHref, useLocale } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";
import { getSymbol } from "@/modules/devanagari/alphabet";
import { LESSONS } from "@/modules/devanagari/lessons";
import { format } from "@/modules/i18n";

/**
 * The lesson path. This is a real sequence, so lessons are numbered on a vertical
 * line; each stop shows the letters it teaches rather than a generic card.
 */
export function LessonList() {
  const dict = useDict();
  const locale = useLocale();
  const href = useHref();
  const [progress] = useProgress();
  const nextId = LESSONS.find((l) => !progress.completedLessons.includes(l.id))?.id;

  return (
    <ol className="relative" data-testid="lesson-list">
      <span aria-hidden="true" className="absolute bottom-6 left-[15px] top-6 w-px bg-line" />
      {LESSONS.map((lesson, i) => {
        const done = progress.completedLessons.includes(lesson.id);
        const isNext = lesson.id === nextId;
        const preview = lesson.symbolIds.slice(0, 6).map((id) => getSymbol(id)!.display);
        return (
          <li key={lesson.id} data-lesson-id={lesson.id} data-completed={done}>
            <Link
              href={href(`/lessons/${lesson.id}`)}
              className="group relative grid grid-cols-[32px_1fr] items-start gap-x-4 rounded-md py-4 pr-2 hover:bg-panel/50 sm:grid-cols-[32px_1fr_auto] sm:items-center"
            >
              <span
                aria-hidden="true"
                className={`relative z-10 mt-0.5 flex size-8 items-center justify-center rounded-full border text-xs tabular-nums ${
                  done ? "border-ok bg-ok text-night" : isNext ? "border-gold bg-night text-gold" : "border-line bg-night text-parchment"
                }`}
              >
                {done ? "✓" : i + 1}
              </span>
              <span>
                <span className="sr-only">{format(dict.lessons.lessonNumber, { n: i + 1 })}. </span>
                <span className={`block font-semibold ${isNext ? "text-gold" : "text-ivory"} group-hover:text-gold`}>
                  {lesson.title[locale]}
                </span>
                <span className="block text-sm text-parchment">
                  {format(dict.lessons.signs, { n: lesson.symbolIds.length })}
                  {done && <span className="text-ok"> · {dict.lessons.completed}</span>}
                </span>
              </span>
              <span lang="sa-Deva" aria-hidden="true" className="col-start-2 mt-1 font-deva text-2xl tracking-wide text-ivory/80 sm:col-start-3 sm:mt-0">
                {preview.join(" ")}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
