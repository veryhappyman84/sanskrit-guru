// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { renderWithLocale, resetBrowserState } from "@/components/test-utils";
import { PROGRESS_STORAGE_KEY } from "@/modules/devanagari/progress";
import { WritingStudioRoute } from "./WritingStudio";

beforeAll(() => {
  // jsdom has no canvas implementation: drawing logic runs, painting is skipped.
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
beforeEach(resetBrowserState);
afterEach(cleanup);

function stroke(canvas: HTMLElement, pointerType: string, pressure = 0.5) {
  fireEvent.pointerDown(canvas, { pointerType, pointerId: 1, clientX: 20, clientY: 20, button: 0, pressure });
  fireEvent.pointerMove(canvas, { pointerType, pointerId: 1, clientX: 120, clientY: 60, pressure });
  fireEvent.pointerMove(canvas, { pointerType, pointerId: 1, clientX: 160, clientY: 160, pressure });
  fireEvent.pointerUp(canvas, { pointerType, pointerId: 1 });
}

describe("WritingStudio", () => {
  it("draws with touch, stylus and mouse; undo, redo and clear work", () => {
    renderWithLocale(<WritingStudioRoute initialSymbolId="c-ka" />);
    const canvas = screen.getByTestId("writing-canvas");
    stroke(canvas, "touch");
    expect(canvas).toHaveAttribute("data-strokes", "1");
    expect(canvas).toHaveAttribute("data-last-pointer", "touch");
    stroke(canvas, "pen", 0.9);
    expect(canvas).toHaveAttribute("data-last-pointer", "pen");
    stroke(canvas, "mouse");
    expect(canvas).toHaveAttribute("data-strokes", "3");

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(canvas).toHaveAttribute("data-strokes", "2");
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(canvas).toHaveAttribute("data-strokes", "3");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(canvas).toHaveAttribute("data-strokes", "0");
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it("supports Ctrl+Z / Ctrl+Shift+Z keyboard shortcuts", () => {
    renderWithLocale(<WritingStudioRoute initialSymbolId="c-ka" />);
    const canvas = screen.getByTestId("writing-canvas");
    stroke(canvas, "mouse");
    fireEvent.keyDown(screen.getByRole("button", { name: "Undo" }), { key: "z", ctrlKey: true });
    expect(canvas).toHaveAttribute("data-strokes", "0");
    fireEvent.keyDown(screen.getByRole("button", { name: "Redo" }), { key: "Z", ctrlKey: true, shiftKey: true });
    expect(canvas).toHaveAttribute("data-strokes", "1");
  });

  it("ignores right mouse button", () => {
    renderWithLocale(<WritingStudioRoute initialSymbolId="c-ka" />);
    const canvas = screen.getByTestId("writing-canvas");
    fireEvent.pointerDown(canvas, { pointerType: "mouse", button: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(canvas, { pointerType: "mouse" });
    expect(canvas).toHaveAttribute("data-strokes", "0");
  });

  it("labels the guide as illustrative and never claims assessment", () => {
    renderWithLocale(<WritingStudioRoute initialSymbolId="c-ka" />);
    expect(screen.getByTestId("guide-note").textContent).toMatch(/illustrative tracing guide/);
    expect(screen.getByTestId("guide-note").textContent).toMatch(/not assessed/);
    fireEvent.click(screen.getByRole("button", { name: "Tracing guide" }));
    expect(screen.queryByTestId("tracing-guide")).not.toBeInTheDocument();
  });

  it("records practice in local progress and switches letters with a fresh canvas", () => {
    renderWithLocale(<WritingStudioRoute initialSymbolId="c-ka" />, "ru");
    const done = screen.getByRole("button", { name: "Я потренировал(а) эту букву" });
    expect(done).toBeDisabled();
    stroke(screen.getByTestId("writing-canvas"), "touch");
    fireEvent.click(done);
    expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY)!).writingPractice).toEqual({ "c-ka": 1 });
    expect(screen.getByTestId("practised-count")).toHaveTextContent("Тренировок: 1");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "c-kha" } });
    expect(screen.getByTestId("writing-canvas")).toHaveAttribute("data-strokes", "0");
    expect(screen.getByTestId("tracing-guide")).toHaveTextContent("ख");
  });
});
