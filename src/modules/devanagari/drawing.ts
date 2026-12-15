/**
 * Writing Studio drawing model (D01.4). Pure and framework-free so it can be
 * tested without a canvas. Coordinates are normalized to 0..1 so drawings are
 * independent of screen size. No handwriting assessment is performed.
 */
export interface Point {
  x: number;
  y: number;
  /** Pen pressure 0..1 (mouse/touch report 0.5). */
  p: number;
}
export type Stroke = Point[];

export interface DrawingState {
  strokes: Stroke[];
  /** Strokes removed by undo, available for redo. */
  undone: Stroke[];
  current: Stroke | null;
}

export const emptyDrawing = (): DrawingState => ({ strokes: [], undone: [], current: null });

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const norm = (pt: Point): Point => ({ x: clamp(pt.x), y: clamp(pt.y), p: clamp(pt.p) });

export function beginStroke(s: DrawingState, pt: Point): DrawingState {
  return { ...s, current: [norm(pt)] };
}

/** Points closer than `minDistance` to the previous one are skipped to keep strokes compact. */
export function extendStroke(s: DrawingState, pt: Point, minDistance = 0.002): DrawingState {
  if (!s.current) return s;
  const last = s.current[s.current.length - 1]!;
  const n = norm(pt);
  if (Math.hypot(n.x - last.x, n.y - last.y) < minDistance) return s;
  return { ...s, current: [...s.current, n] };
}

/** Finishing a stroke clears the redo stack (a new action after undo). */
export function endStroke(s: DrawingState): DrawingState {
  if (!s.current) return s;
  return { strokes: [...s.strokes, s.current], undone: [], current: null };
}

export function undo(s: DrawingState): DrawingState {
  if (s.strokes.length === 0) return s;
  return { strokes: s.strokes.slice(0, -1), undone: [...s.undone, s.strokes[s.strokes.length - 1]!], current: null };
}

export function redo(s: DrawingState): DrawingState {
  if (s.undone.length === 0) return s;
  return { strokes: [...s.strokes, s.undone[s.undone.length - 1]!], undone: s.undone.slice(0, -1), current: null };
}

export function clear(): DrawingState {
  return emptyDrawing();
}

export const canUndo = (s: DrawingState) => s.strokes.length > 0;
export const canRedo = (s: DrawingState) => s.undone.length > 0;
export const pointCount = (s: DrawingState) => s.strokes.reduce((n, st) => n + st.length, 0);

/**
 * Frames for replaying the user's own strokes: frame k shows the first k points
 * across all strokes, in drawing order.
 */
export function replayFrame(strokes: readonly Stroke[], k: number): Stroke[] {
  const out: Stroke[] = [];
  let left = k;
  for (const st of strokes) {
    if (left <= 0) break;
    out.push(st.slice(0, left));
    left -= st.length;
  }
  return out;
}
