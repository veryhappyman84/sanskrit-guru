"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDict, useHref, useLocale } from "@/components/providers/LocaleProvider";
import { useProgress } from "@/components/providers/stores";
import { ALL_SYMBOLS, getSymbol } from "@/modules/devanagari/alphabet";
import {
  beginStroke,
  canRedo,
  canUndo,
  clear,
  emptyDrawing,
  endStroke,
  extendStroke,
  redo,
  replayFrame,
  undo,
  type DrawingState,
  type Stroke,
} from "@/modules/devanagari/drawing";
import { format } from "@/modules/i18n";

const INK = "#efe7d6";

function paint(canvas: HTMLCanvasElement, strokes: readonly Stroke[], current: Stroke | null) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return; // e.g. test environments without canvas support
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  const base = width / 40;
  for (const st of current ? [...strokes, current] : strokes) {
    if (st.length === 0) continue;
    if (st.length === 1) {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(st[0]!.x * width, st[0]!.y * height, base * 0.5, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    for (let i = 1; i < st.length; i++) {
      const a = st[i - 1]!;
      const b = st[i]!;
      ctx.lineWidth = base * (0.6 + b.p * 0.8);
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    }
  }
}

export function WritingStudio({ symbolId, onSelect }: { symbolId: string; onSelect: (id: string) => void }) {
  const dict = useDict();
  const locale = useLocale();
  const href = useHref();
  const [progress, dispatch] = useProgress();
  const symbol = getSymbol(symbolId) ?? ALL_SYMBOLS[0]!;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState<DrawingState>(emptyDrawing);
  const [guide, setGuide] = useState(true);
  const [replaying, setReplaying] = useState(false);
  const [lastPointer, setLastPointer] = useState<string>("");
  const drawingRef = useRef(drawing);
  const pointerActive = useRef(false);
  useEffect(() => {
    drawingRef.current = drawing;
  }, [drawing]);

  // Keep the backing store sharp on high-density screens.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      paint(canvas, drawingRef.current.strokes, drawingRef.current.current);
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
  }, []);

  useEffect(() => {
    if (!replaying && canvasRef.current) paint(canvasRef.current, drawing.strokes, drawing.current);
  }, [drawing, replaying]);

  const toPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
      p: e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (replaying || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* synthetic or already-released pointers cannot be captured; drawing still works */
    }
    pointerActive.current = true;
    setLastPointer(e.pointerType);
    // Read coordinates now: React clears e.currentTarget before a deferred state updater runs.
    const pt = toPoint(e);
    setDrawing((d) => beginStroke(d, pt));
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointerActive.current) return;
    e.preventDefault();
    const pt = toPoint(e);
    setDrawing((d) => extendStroke(d, pt));
  };
  const onPointerUp = () => {
    if (!pointerActive.current) return;
    pointerActive.current = false;
    setDrawing((d) => endStroke(d));
  };

  const doUndo = useCallback(() => setDrawing((d) => undo(d)), []);
  const doRedo = useCallback(() => setDrawing((d) => redo(d)), []);

  const replay = () => {
    const canvas = canvasRef.current;
    const strokes = drawing.strokes;
    const total = strokes.reduce((n, s) => n + s.length, 0);
    if (!canvas || total === 0) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      paint(canvas, strokes, null);
      return;
    }
    setReplaying(true);
    let k = 0;
    const step = () => {
      k += Math.max(1, Math.ceil(total / 90));
      paint(canvas, replayFrame(strokes, k), null);
      if (k < total) requestAnimationFrame(step);
      else setReplaying(false);
    };
    paint(canvas, [], null);
    requestAnimationFrame(step);
  };

  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z work anywhere on the page (a disabled button may
  // have just lost focus), except while typing in a form control.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) doRedo();
        else doUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doUndo, doRedo]);

  const practised = progress.writingPractice[symbol.id] ?? 0;
  const btn = "rounded-full border border-line px-4 py-2 text-sm hover:border-gold disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,28rem)_1fr]">
      <div>
        <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-line bg-panel/70">
          {/* Ruled baseline and head-line (śirorekhā zone) for orientation. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-[30%] border-t border-dashed border-line" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-[75%] border-t border-dashed border-line" />
          {guide && (
            <span
              aria-hidden="true"
              lang="sa-Deva"
              data-testid="tracing-guide"
              className="pointer-events-none absolute inset-0 flex select-none items-center justify-center font-deva text-[min(62vw,16rem)] leading-none text-ivory/15"
            >
              {symbol.display}
            </span>
          )}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={format(dict.write.canvas, { name: `${symbol.text} (${symbol.iast || symbol.name[locale]})` })}
            data-testid="writing-canvas"
            data-strokes={drawing.strokes.length}
            data-last-pointer={lastPointer}
            className="absolute inset-0 size-full cursor-crosshair touch-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") onPointerUp();
            }}
          />
        </div>
        <p className="mt-2 text-xs text-parchment" data-testid="stroke-count">
          {format(dict.write.strokes, { n: drawing.strokes.length })}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={doUndo} disabled={!canUndo(drawing) || replaying} aria-keyshortcuts="Control+Z Meta+Z">
            {dict.write.undo}
          </button>
          <button type="button" className={btn} onClick={doRedo} disabled={!canRedo(drawing) || replaying} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z">
            {dict.write.redo}
          </button>
          <button type="button" className={btn} onClick={() => setDrawing(clear())} disabled={drawing.strokes.length === 0 || replaying}>
            {dict.write.clear}
          </button>
          <button type="button" className={btn} onClick={replay} disabled={drawing.strokes.length === 0 || replaying}>
            {dict.write.replay}
          </button>
          <button type="button" className={btn} aria-pressed={guide} onClick={() => setGuide((g) => !g)}>
            {dict.write.guide}
          </button>
        </div>
      </div>

      <div className="space-y-5">
        <p className="text-sm text-parchment" data-testid="guide-note">{dict.write.guideNote}</p>
        <label className="block text-sm">
          <span className="text-parchment">{dict.write.choose}</span>
          <select
            className="mt-1 block w-full max-w-xs rounded-md border border-line bg-panel px-3 py-2 font-deva text-lg text-ivory"
            value={symbol.id}
            onChange={(e) => {
              window.history.replaceState(null, "", href(`/write/${e.target.value}`));
              onSelect(e.target.value);
            }}
          >
            {ALL_SYMBOLS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.display} {s.iast}
              </option>
            ))}
          </select>
        </label>
        <div>
          <button
            type="button"
            onClick={() => dispatch({ type: "writing_practiced", symbolId: symbol.id })}
            disabled={drawing.strokes.length === 0}
            className="rounded-full bg-gold px-5 py-2 font-semibold text-night hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-40"
          >
            {dict.write.done}
          </button>
          <p className="mt-2 text-sm text-parchment" data-testid="practised-count" aria-live="polite">
            {format(dict.write.practised, { n: practised })}
          </p>
        </div>
        <Link href={href(`/alphabet/${symbol.id}`)} className="inline-block text-sm text-gold underline underline-offset-2">
          <span lang="sa-Deva" className="font-deva">{symbol.display}</span> {symbol.iast} — {dict.symbol.about}
        </Link>
      </div>
    </div>
  );

}

/** Owns the selected letter so the picker can switch letters without a full navigation. */
export function WritingStudioRoute({ initialSymbolId }: { initialSymbolId: string }) {
  const [id, setId] = useState(initialSymbolId);
  // Keyed by letter: switching letters starts a fresh drawing.
  return <WritingStudio key={id} symbolId={id} onSelect={setId} />;
}
