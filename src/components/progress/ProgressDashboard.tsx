"use client";

import Link from "next/link";
import { useState } from "react";
import { useDict, useHref, useLocale } from "@/components/providers/LocaleProvider";
import { useProgress, useProgressMeta } from "@/components/providers/stores";
import { ALL_SYMBOLS, getSymbol } from "@/modules/devanagari/alphabet";
import { LESSONS } from "@/modules/devanagari/lessons";
import { topMistakes } from "@/modules/devanagari/progress";
import { ProgressBackup } from "./ProgressBackup";

export function ProgressDashboard() {
  const dict = useDict();
  const href = useHref();
  const locale = useLocale();
  const [progress, dispatch] = useProgress();
  const meta = useProgressMeta();
  const [confirming, setConfirming] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  const quizzes = progress.quizResults;
  const average = quizzes.length ? Math.round(quizzes.reduce((s, q) => s + q.score, 0) / quizzes.length) : null;
  const mistakes = topMistakes(progress);

  const stats: Array<[string, string, string, string]> = [
    ["learned", dict.progress.learned, `${progress.learnedSymbols.length}`, `/ ${ALL_SYMBOLS.length}`],
    ["lessons", dict.progress.lessons, `${progress.completedLessons.length}`, `/ ${LESSONS.length}`],
    ["quizzes", dict.progress.quizzes, `${quizzes.length}`, ""],
    ["average", dict.progress.average, average === null ? "—" : `${average}`, average === null ? "" : "%"],
  ];

  return (
    <div className="space-y-10" data-testid="progress-dashboard">
      {!meta.persistent && <p className="rounded-md border border-err p-3 text-sm text-err">{dict.progress.notPersistent}</p>}
      {meta.loadStatus === "reset_invalid" && <p className="rounded-md border border-line p-3 text-sm text-parchment">{dict.progress.recovered}</p>}
      {meta.loadStatus === "repaired" && <p className="rounded-md border border-line p-3 text-sm text-parchment">{dict.progress.repaired}</p>}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
        {stats.map(([key, label, value, suffix]) => (
          <div key={key} className="bg-night p-4">
            <dt className="text-xs text-parchment">{label}</dt>
            <dd className="mt-1 text-3xl font-semibold" data-testid={`stat-${key}`}>
              {value}
              <span className="ml-1 text-base font-normal text-parchment">{suffix}</span>
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="h-mistakes">
        <h2 id="h-mistakes" className="text-sm font-semibold text-gold">{dict.progress.mistakes}</h2>
        {mistakes.length === 0 ? (
          <p className="mt-2 text-parchment">{dict.practice.noMistakes}</p>
        ) : (
          <>
            <ul className="mt-3 flex flex-wrap gap-2" data-testid="mistake-list">
              {mistakes.map((id) => {
                const s = getSymbol(id)!;
                return (
                  <li key={id}>
                    <Link href={href(`/alphabet/${id}`)} className="flex items-baseline gap-2 rounded-md border border-line px-3 py-1.5 hover:border-gold">
                      <span lang="sa-Deva" className="font-deva text-xl">{s.display}</span>
                      <span className="text-xs text-parchment">×{progress.mistakes[id]}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Link href={href("/practice")} className="mt-3 inline-block text-sm text-gold underline underline-offset-2">
              {dict.progress.practiseMistakes}
            </Link>
          </>
        )}
      </section>

      <section aria-labelledby="h-recent">
        <h2 id="h-recent" className="text-sm font-semibold text-gold">{dict.progress.recent}</h2>
        {quizzes.length === 0 ? (
          <p className="mt-2 text-parchment">{dict.progress.noQuizzes}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
            {[...quizzes].reverse().slice(0, 8).map((q) => (
              <li key={q.id + q.at} className="flex justify-between py-2">
                <span>{q.lessonId ? LESSONS.find((l) => l.id === q.lessonId)?.title[locale] ?? q.lessonId : dict.practice.title}</span>
                <span className="text-parchment">
                  {q.correct}/{q.total} · {q.score}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ProgressBackup />

      <section aria-labelledby="h-reset" className="border-t border-line pt-6">
        <h2 id="h-reset" className="sr-only">{dict.progress.reset}</h2>
        {resetDone && <p className="mb-3 text-sm text-ok" role="status">{dict.progress.resetDone}</p>}
        {!confirming ? (
          <button type="button" onClick={() => { setConfirming(true); setResetDone(false); }} className="rounded-full border border-err px-5 py-2 text-sm text-err hover:bg-err/10">
            {dict.progress.reset}
          </button>
        ) : (
          <div role="alertdialog" aria-labelledby="reset-q" className="rounded-md border border-err p-4">
            <p id="reset-q" className="text-sm">{dict.progress.resetConfirm}</p>
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  dispatch({ type: "reset" });
                  setConfirming(false);
                  setResetDone(true);
                }}
                className="rounded-full bg-err px-4 py-2 text-sm font-semibold text-night"
              >
                {dict.progress.resetYes}
              </button>
              <button type="button" autoFocus onClick={() => setConfirming(false)} className="rounded-full border border-line px-4 py-2 text-sm">
                {dict.progress.resetNo}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
