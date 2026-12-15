"use client";

import { useDict } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";

export function LearnedToggle({ symbolId }: { symbolId: string }) {
  const dict = useDict();
  const [progress, dispatch] = useProgress();
  const learned = progress.learnedSymbols.includes(symbolId);
  return (
    <button
      type="button"
      aria-pressed={learned}
      data-testid="learned-toggle"
      onClick={() => dispatch({ type: "set_learned", symbolId, learned: !learned })}
      className={`rounded-full border px-4 py-2 text-sm transition-colors ${
        learned ? "border-ok bg-ok/10 text-ok" : "border-line text-ivory hover:border-gold"
      }`}
    >
      {learned ? `✓ ${dict.symbol.learned}` : dict.symbol.markLearned}
    </button>
  );
}

/** Small dot shown on tiles of learned symbols. */
export function LearnedDot({ symbolId, label }: { symbolId: string; label: string }) {
  const [progress] = useProgress();
  if (!progress.learnedSymbols.includes(symbolId)) return null;
  return (
    <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-ok" role="img" aria-label={label} />
  );
}
