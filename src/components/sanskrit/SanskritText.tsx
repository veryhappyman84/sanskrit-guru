"use client";

import { useScript } from "@/components/providers/stores";

interface Props {
  /** Devanagari form (canonical). */
  deva: string;
  /** IAST form. */
  iast: string;
  className?: string;
  /** Show both scripts: the preferred one large, the other below. */
  both?: boolean;
  /** Force a script regardless of the user's preference. */
  force?: "devanagari" | "iast";
}

/** Renders Sanskrit in the user's preferred script, with correct lang tags. */
export function SanskritText({ deva, iast, className = "", both = false, force }: Props) {
  const [pref] = useScript();
  const script = force ?? pref;
  const primary =
    script === "devanagari" ? (
      <span lang="sa-Deva" className={`font-deva ${className}`} data-script="devanagari">
        {deva}
      </span>
    ) : (
      <span lang="sa-Latn" className={`font-iast ${className}`} data-script="iast">
        {iast || "—"}
      </span>
    );
  if (!both) return primary;
  return (
    <span className="inline-flex flex-col items-center gap-1">
      {primary}
      <span
        lang={script === "devanagari" ? "sa-Latn" : "sa-Deva"}
        className={`text-parchment ${script === "devanagari" ? "font-iast" : "font-deva"} text-base`}
      >
        {script === "devanagari" ? iast || "—" : deva}
      </span>
    </span>
  );
}
