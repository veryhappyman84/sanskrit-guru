"use client";

import { useState } from "react";
import { useDict } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";
import { ALL_SYMBOLS } from "@/modules/devanagari/alphabet";
import { EXERCISE_TYPES, type ExerciseType } from "@/modules/devanagari/exercises";
import { topMistakes } from "@/modules/devanagari/progress";
import { QuizRunner } from "./QuizRunner";

type Scope = "all" | "learned" | "mistakes";
const ALL_IDS = ALL_SYMBOLS.map((s) => s.id);

export function PracticePanel({ initialScope = "all" }: { initialScope?: Scope }) {
  const dict = useDict();
  const [progress] = useProgress();
  const [type, setType] = useState<ExerciseType | "mixed">("mixed");
  const [scope, setScope] = useState<Scope>(initialScope);
  const [running, setRunning] = useState<{ type: ExerciseType | "mixed"; ids: string[]; key: string } | null>(null);

  const idsFor = (s: Scope) =>
    s === "all" ? ALL_IDS : s === "learned" ? progress.learnedSymbols : topMistakes(progress, 20);
  const ids = idsFor(scope);
  const emptyMessage = scope === "learned" ? dict.practice.noLearned : scope === "mistakes" ? dict.practice.noMistakes : null;

  return (
    <div className="space-y-6">
      <form
        className="grid gap-5 rounded-lg border border-line bg-panel/50 p-5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (ids.length) setRunning({ type, ids: [...ids], key: `practice:${type}:${scope}:${Date.now()}` });
        }}
      >
        <fieldset>
          <legend className="text-sm font-semibold text-gold">{dict.practice.type}</legend>
          <div className="mt-2 space-y-1.5">
            {(["mixed", ...EXERCISE_TYPES] as const).map((t) => (
              <label key={t} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="accent-[var(--gold)]" />
                {t === "mixed" ? dict.practice.mixed : dict.practice.types[t]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold text-gold">{dict.practice.scope}</legend>
          <div className="mt-2 space-y-1.5">
            {(["all", "learned", "mistakes"] as const).map((s) => (
              <label key={s} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="scope" value={s} checked={scope === s} onChange={() => setScope(s)} className="accent-[var(--gold)]" />
                {dict.practice.scopes[s]}
                {s !== "all" && <span className="text-xs text-parchment">({idsFor(s).length})</span>}
              </label>
            ))}
          </div>
          {ids.length === 0 && emptyMessage && <p className="mt-3 text-sm text-parchment">{emptyMessage}</p>}
          <button
            type="submit"
            disabled={ids.length === 0}
            className="mt-5 rounded-full bg-gold px-5 py-2 font-semibold text-night hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-40"
          >
            {dict.practice.start}
          </button>
        </fieldset>
      </form>

      {running && (
        <QuizRunner key={running.key} symbolIds={running.ids} type={running.type} lessonId={null} quizKey={running.key} count={10} />
      )}
    </div>
  );
}
