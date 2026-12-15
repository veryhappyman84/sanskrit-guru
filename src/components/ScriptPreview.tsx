"use client";

import { useState } from "react";
import { devanagariToIast, type ScriptId } from "@/modules/sanskrit";

interface ScriptPreviewProps {
  words: string[];
  labels: { title: string; caption: string; devanagari: string; iast: string };
}

/** Shows Sanskrit words in Devanagari or IAST. Devanagari input is canonical. */
export function ScriptPreview({ words, labels }: ScriptPreviewProps) {
  const [script, setScript] = useState<ScriptId>("devanagari");

  const options: Array<{ id: ScriptId; label: string }> = [
    { id: "devanagari", label: labels.devanagari },
    { id: "iast", label: labels.iast },
  ];

  return (
    <section aria-labelledby="script-preview-title" className="rounded-xl border border-line p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="script-preview-title" className="text-xl font-semibold">
          {labels.title}
        </h2>
        <div role="group" aria-label={labels.title} className="flex gap-1">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={script === o.id}
              onClick={() => setScript(o.id)}
              className={
                script === o.id
                  ? "rounded bg-accent px-3 py-1 text-sm text-white"
                  : "rounded border border-line px-3 py-1 text-sm"
              }
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <ul data-testid="script-words" data-script={script} className="mt-5 flex flex-wrap gap-4">
        {words.map((word) => (
          <li
            key={word}
            lang={script === "devanagari" ? "sa-Deva" : "sa-Latn"}
            className={script === "devanagari" ? "font-deva text-3xl" : "text-2xl italic"}
          >
            {script === "devanagari" ? word : devanagariToIast(word)}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">{labels.caption}</p>
    </section>
  );
}
