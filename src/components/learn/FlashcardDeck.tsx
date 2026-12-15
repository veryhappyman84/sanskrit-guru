"use client";

import { useMemo, useState } from "react";
import { useDict, useLocale } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";
import { ALL_SYMBOLS, CATEGORY_LABEL, getSymbol } from "@/modules/devanagari/alphabet";
import { LESSONS } from "@/modules/devanagari/lessons";
import { flashcardQueue } from "@/modules/devanagari/progress";
import { format } from "@/modules/i18n";

const ROUND = 12;
/** Signs with a standalone reading (virāma has none, so it has no flashcard). */
const CARD_IDS = ALL_SYMBOLS.filter((s) => s.iast !== "").map((s) => s.id);

export function FlashcardDeck() {
  const dict = useDict();
  const locale = useLocale();
  const [progress, dispatch] = useProgress();
  const [deck, setDeck] = useState<string>("all");
  const [round, setRound] = useState(0);
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knewCount, setKnewCount] = useState(0);

  const pool = deck === "all" ? CARD_IDS : (LESSONS.find((l) => l.id === deck)?.symbolIds ?? []).filter((id) => CARD_IDS.includes(id));
  // The queue is fixed when a round starts, so reviewing a card does not reshuffle the current round.
  const queue = useMemo(
    () => flashcardQueue(progress, pool).slice(0, ROUND),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute only on new round or deck
    [round, deck],
  );
  const id = queue[pos];
  const card = id ? getSymbol(id) : undefined;

  const answer = (knew: boolean) => {
    if (!id) return;
    dispatch({ type: "flashcard_reviewed", symbolId: id, knew });
    if (knew) setKnewCount((k) => k + 1);
    setFlipped(false);
    setPos((p) => p + 1);
  };
  const restart = () => {
    setRound((r) => r + 1);
    setPos(0);
    setFlipped(false);
    setKnewCount(0);
  };

  return (
    <div className="space-y-5">
      <label className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-parchment">{dict.nav.lessons}</span>
        <select
          value={deck}
          onChange={(e) => {
            setDeck(e.target.value);
            setPos(0);
            setFlipped(false);
            setKnewCount(0);
          }}
          className="rounded-md border border-line bg-panel px-3 py-2 text-ivory"
        >
          <option value="all">{dict.practice.scopes.all}</option>
          {LESSONS.map((l, i) => (
            <option key={l.id} value={l.id}>
              {i + 1}. {l.title[locale]}
            </option>
          ))}
        </select>
      </label>

      {card ? (
        <div data-testid="flashcard" data-symbol-id={card.id} data-flipped={flipped}>
          <p className="text-xs text-parchment">
            {format(dict.flashcards.card, { n: pos + 1, total: queue.length })} ·{" "}
            {format(dict.flashcards.box, { n: progress.flashcards[card.id]?.box ?? 1 })}
          </p>
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? card.iast : dict.flashcards.show}
            className="mt-2 flex aspect-[4/3] w-full max-w-md flex-col items-center justify-center rounded-lg border border-line bg-panel/60 transition-colors hover:border-gold"
          >
            <span lang="sa-Deva" className="font-deva text-8xl leading-tight">
              {card.display}
            </span>
            {flipped ? (
              <span className="mt-3 flex flex-col items-center" aria-live="polite">
                <span lang="sa-Latn" className="font-iast text-3xl text-gold" data-testid="flashcard-answer">
                  {card.iast}
                </span>
                <span className="mt-1 text-sm text-parchment">{CATEGORY_LABEL[card.category][locale]}</span>
              </span>
            ) : (
              <span className="mt-3 text-sm text-parchment">{dict.flashcards.show}</span>
            )}
          </button>
          {flipped && (
            <div className="mt-4 flex gap-3">
              <button type="button" onClick={() => answer(false)} className="rounded-full border border-err px-5 py-2 text-err hover:bg-err/10">
                {dict.flashcards.again}
              </button>
              <button type="button" onClick={() => answer(true)} className="rounded-full bg-gold px-5 py-2 font-semibold text-night hover:bg-ivory">
                {dict.flashcards.knew}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-line bg-panel/60 p-6" data-testid="flashcards-done">
          <p aria-live="polite">{format(dict.flashcards.done, { knew: knewCount, total: queue.length })}</p>
          <button type="button" onClick={restart} className="mt-4 rounded-full bg-gold px-5 py-2 font-semibold text-night hover:bg-ivory">
            {dict.flashcards.restart}
          </button>
        </div>
      )}
    </div>
  );
}
