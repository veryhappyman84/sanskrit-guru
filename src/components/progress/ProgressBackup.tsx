"use client";

import { useRef, useState } from "react";
import { useDict } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";
import { MAX_IMPORT_BYTES, exportFileName, exportProgress, parseImport, summarize, type ImportResult } from "@/modules/devanagari/progress-transfer";

type Ok = Extract<ImportResult, { ok: true }>;

/** Local export / import of progress (A01-004). No network: Blob download and File reading only. */
export function ProgressBackup() {
  const dict = useDict();
  const b = dict.progress.backup;
  const [progress, dispatch] = useProgress();
  const [pending, setPending] = useState<Ok | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string; details?: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([exportProgress(progress)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMessage({ kind: "ok", text: b.exported });
  };

  const onFile = async (file: File | undefined) => {
    setPending(null);
    setMessage(null);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setMessage({ kind: "error", text: b.errors.too_large });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setMessage({ kind: "error", text: b.errors.read_failed });
      return;
    }
    const r = parseImport(text);
    if (r.ok) setPending(r);
    else setMessage({ kind: "error", text: b.errors[r.error], details: r.details });
    if (fileRef.current) fileRef.current.value = "";
  };

  const confirm = () => {
    if (!pending) return;
    dispatch({ type: "replace", progress: pending.progress });
    setPending(null);
    setMessage({ kind: "ok", text: b.imported });
  };

  const current = summarize(progress);
  const rows: Array<[string, keyof typeof current]> = [
    [b.learned, "learnedSymbols"],
    [b.lessons, "completedLessons"],
    [b.quizzes, "quizResults"],
    [b.flashcards, "flashcards"],
  ];

  return (
    <section aria-labelledby="h-backup" className="border-t border-line pt-6" data-testid="progress-backup">
      <h2 id="h-backup" className="text-sm font-semibold text-gold">{b.title}</h2>
      <p className="mt-1 max-w-prose text-sm text-parchment">{b.lead}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={download} className="rounded-full border border-line px-4 py-2 text-sm hover:border-gold" data-testid="export-progress">
          {b.export}
        </button>
        <label className="cursor-pointer rounded-full border border-line px-4 py-2 text-sm hover:border-gold focus-within:outline focus-within:outline-2 focus-within:outline-gold">
          {b.import}
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            data-testid="import-progress"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
      </div>

      <div aria-live="polite">
        {message && (
          <div className={`mt-4 text-sm ${message.kind === "ok" ? "text-ok" : "text-err"}`} data-testid="backup-message" data-kind={message.kind}>
            <p>{message.text}</p>
            {message.details && message.details.length > 0 && (
              <ul className="mt-1 list-inside list-disc text-xs text-parchment">
                {message.details.slice(0, 5).map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {pending && (
        <div role="alertdialog" aria-labelledby="import-preview-title" className="mt-4 rounded-md border border-gold p-4" data-testid="import-preview">
          <h3 id="import-preview-title" className="font-semibold">{b.previewTitle}</h3>
          <p className="mt-1 text-xs text-parchment">
            {b.exportedAt}: <time dateTime={pending.exportedAt}>{pending.exportedAt.replace("T", " ").slice(0, 16)}</time>
          </p>
          <table className="mt-3 w-full max-w-md text-sm">
            <thead>
              <tr className="text-left text-xs text-parchment">
                <th className="font-normal" />
                <th className="font-normal">{b.current}</th>
                <th className="font-normal">{b.incoming}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, key]) => (
                <tr key={key}>
                  <th scope="row" className="py-1 text-left font-normal">{label}</th>
                  <td className="tabular-nums">{current[key] as number}</td>
                  <td className="tabular-nums text-gold" data-testid={`incoming-${key}`}>{pending.summary[key] as number}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-err">{b.warning}</p>
          <div className="mt-3 flex gap-3">
            <button type="button" onClick={confirm} className="rounded-full bg-gold px-4 py-2 text-sm font-semibold text-night">
              {b.replace}
            </button>
            <button type="button" autoFocus onClick={() => setPending(null)} className="rounded-full border border-line px-4 py-2 text-sm">
              {b.cancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
