"use client";

import Link from "next/link";
import { useDict, useHref } from "@/components/providers/LocaleProvider";
import { SanskritText } from "@/components/sanskrit/SanskritText";
import { LearnedDot } from "@/components/alphabet/LearnedToggle";
import type { DevanagariSymbol } from "@/modules/devanagari/types";

/** One letter in the explorer. The tile shows the preferred script large, the other small. */
export function SymbolTile({ symbol, rare = false }: { symbol: DevanagariSymbol; rare?: boolean }) {
  const dict = useDict();
  const href = useHref();
  return (
    <Link
      href={href(`/alphabet/${symbol.id}`)}
      data-testid={`tile-${symbol.id}`}
      className="group relative flex min-h-20 flex-col items-center justify-center rounded-md border border-line bg-panel/60 px-2 py-3 transition-colors hover:border-gold"
    >
      <SanskritText deva={symbol.display} iast={symbol.iast} both className="text-3xl leading-none text-ivory group-hover:text-gold" />
      {rare && <span className="mt-1 text-[10px] text-parchment">{dict.alphabet.rare}</span>}
      <LearnedDot symbolId={symbol.id} label={dict.alphabet.learned} />
    </Link>
  );
}
