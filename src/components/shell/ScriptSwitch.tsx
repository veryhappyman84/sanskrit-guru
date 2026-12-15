"use client";

import { useDict } from "@/components/providers/LocaleProvider";
import { useScript } from "@/components/providers/stores";
import type { ScriptId } from "@/modules/sanskrit";

/** Global Devanagari / IAST switch. Remembered in this browser. */
export function ScriptSwitch({ compact = false }: { compact?: boolean }) {
  const dict = useDict();
  const [script, setScript] = useScript();
  const options: Array<{ id: ScriptId; label: string; sample: string }> = [
    { id: "devanagari", label: dict.script.devanagari, sample: "क" },
    { id: "iast", label: dict.script.iast, sample: "ka" },
  ];
  return (
    <div role="group" aria-label={dict.script.label} className="flex rounded-full border border-line p-0.5" data-testid="script-switch">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={script === o.id}
          onClick={() => setScript(o.id)}
          className={`rounded-full px-3 py-1 text-sm transition-colors ${
            script === o.id ? "bg-gold text-night" : "text-parchment hover:text-ivory"
          }`}
        >
          {compact ? (
            <span lang={o.id === "devanagari" ? "sa-Deva" : "sa-Latn"} className={o.id === "devanagari" ? "font-deva" : ""}>
              {o.sample}
            </span>
          ) : (
            o.label
          )}
          {compact && <span className="sr-only"> {o.label}</span>}
        </button>
      ))}
    </div>
  );
}
