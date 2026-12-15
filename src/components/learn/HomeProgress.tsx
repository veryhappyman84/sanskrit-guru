"use client";

import Link from "next/link";
import { useDict, useHref, useLocale } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";
import { ALL_SYMBOLS } from "@/modules/devanagari/alphabet";
import { LESSONS } from "@/modules/devanagari/lessons";
import { format } from "@/modules/i18n";

/** Primary call to action: the next unfinished lesson, plus a short status line. */
export function HomeProgress() {
  const dict = useDict();
  const locale = useLocale();
  const href = useHref();
  const [progress] = useProgress();
  const next = LESSONS.find((l) => !progress.completedLessons.includes(l.id));
  const started = progress.completedLessons.length > 0 || progress.learnedSymbols.length > 0;

  return (
    <div className="mt-8" data-testid="home-progress">
      {next ? (
        <Link
          href={href(`/lessons/${next.id}`)}
          className="inline-block rounded-full bg-gold px-6 py-3 font-semibold text-night hover:bg-ivory"
          data-testid="home-cta"
        >
          {started ? format(dict.home.continue, { lesson: next.title[locale] }) : dict.home.start}
        </Link>
      ) : (
        <p className="text-ok">{dict.home.allDone}</p>
      )}
      {started && (
        <p className="mt-4 text-sm text-parchment">
          {format(dict.home.learnedCount, { n: progress.learnedSymbols.length, total: ALL_SYMBOLS.length })}
          {" · "}
          {format(dict.home.lessonsCount, { n: progress.completedLessons.length, total: LESSONS.length })}
        </p>
      )}
    </div>
  );
}
