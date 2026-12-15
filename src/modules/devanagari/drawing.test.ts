import { describe, expect, it } from "vitest";
import {
  beginStroke,
  canRedo,
  canUndo,
  clear,
  emptyDrawing,
  endStroke,
  extendStroke,
  pointCount,
  redo,
  replayFrame,
  undo,
  type DrawingState,
} from "./drawing";

const draw = (s: DrawingState, pts: Array<[number, number]>) => {
  let st = beginStroke(s, { x: pts[0]![0], y: pts[0]![1], p: 0.5 });
  for (const [x, y] of pts.slice(1)) st = extendStroke(st, { x, y, p: 0.5 });
  return endStroke(st);
};

describe("drawing model (D01.4)", () => {
  it("records strokes and clamps points to 0..1", () => {
    const s = draw(emptyDrawing(), [[-1, 0.5], [0.5, 0.5], [2, 0.5]]);
    expect(s.strokes).toHaveLength(1);
    expect(s.strokes[0]!.map((p) => p.x)).toEqual([0, 0.5, 1]);
  });

  it("skips points closer than the minimum distance", () => {
    const s = draw(emptyDrawing(), [[0.5, 0.5], [0.5005, 0.5], [0.6, 0.5]]);
    expect(pointCount(s)).toBe(2);
  });

  it("undo / redo / clear", () => {
    let s = draw(emptyDrawing(), [[0.1, 0.1], [0.2, 0.2]]);
    s = draw(s, [[0.3, 0.3], [0.4, 0.4]]);
    expect(canUndo(s)).toBe(true);
    s = undo(s);
    expect(s.strokes).toHaveLength(1);
    expect(canRedo(s)).toBe(true);
    s = redo(s);
    expect(s.strokes).toHaveLength(2);
    expect(canRedo(s)).toBe(false);
    s = undo(undo(s));
    expect(canUndo(s)).toBe(false);
    expect(undo(s)).toBe(s);
    expect(clear()).toEqual(emptyDrawing());
  });

  it("a new stroke after undo clears the redo stack", () => {
    let s = draw(emptyDrawing(), [[0.1, 0.1], [0.2, 0.2]]);
    s = undo(s);
    s = draw(s, [[0.5, 0.5], [0.6, 0.6]]);
    expect(canRedo(s)).toBe(false);
  });

  it("extend without begin is a no-op; end without begin too", () => {
    const s = emptyDrawing();
    expect(extendStroke(s, { x: 0.5, y: 0.5, p: 0.5 })).toBe(s);
    expect(endStroke(s)).toBe(s);
  });

  it("replay frames reveal points in drawing order", () => {
    let s = draw(emptyDrawing(), [[0.1, 0.1], [0.2, 0.2], [0.3, 0.3]]);
    s = draw(s, [[0.5, 0.5], [0.6, 0.6]]);
    expect(replayFrame(s.strokes, 0)).toEqual([]);
    expect(replayFrame(s.strokes, 2).map((st) => st.length)).toEqual([2]);
    expect(replayFrame(s.strokes, 4).map((st) => st.length)).toEqual([3, 1]);
    expect(replayFrame(s.strokes, 99).map((st) => st.length)).toEqual([3, 2]);
  });
});
