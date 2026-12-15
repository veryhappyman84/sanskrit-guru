// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithLocale, resetBrowserState } from "@/components/test-utils";
import { PROGRESS_STORAGE_KEY, applyProgress, emptyProgress, serializeProgress } from "@/modules/devanagari/progress";
import { exportProgress } from "@/modules/devanagari/progress-transfer";
import { ProgressBackup } from "./ProgressBackup";

beforeEach(resetBrowserState);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function fileFrom(text: string, name = "progress.json") {
  return new File([text], name, { type: "application/json" });
}

const imported = (() => {
  let p = emptyProgress();
  p = applyProgress(p, { type: "set_learned", symbolId: "v-a", learned: true });
  p = applyProgress(p, { type: "set_learned", symbolId: "v-aa", learned: true });
  return exportProgress(p);
})();

describe("ProgressBackup (A01-004)", () => {
  it("export downloads a JSON file without any network request", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      created.push(b);
      return "blob:local";
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const clicks = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderWithLocale(<ProgressBackup />);
    fireEvent.click(screen.getByTestId("export-progress"));
    expect(clicks).toHaveBeenCalledOnce();
    expect(created[0]!.type).toBe("application/json");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("backup-message")).toHaveTextContent("Progress file downloaded.");
  });

  it("shows a preview and does not change progress until confirmed", async () => {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(applyProgress(emptyProgress(), { type: "set_learned", symbolId: "d-1", learned: true })));
    renderWithLocale(<ProgressBackup />);
    fireEvent.change(screen.getByTestId("import-progress"), { target: { files: [fileFrom(imported)] } });
    await waitFor(() => expect(screen.getByTestId("import-preview")).toBeInTheDocument());
    expect(screen.getByTestId("incoming-learnedSymbols")).toHaveTextContent("2");
    // Nothing written yet.
    expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY)!).learnedSymbols).toEqual(["d-1"]);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("import-preview")).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY)!).learnedSymbols).toEqual(["d-1"]);
  });

  it("replaces progress only after explicit confirmation", async () => {
    renderWithLocale(<ProgressBackup />);
    fireEvent.change(screen.getByTestId("import-progress"), { target: { files: [fileFrom(imported)] } });
    await waitFor(() => screen.getByTestId("import-preview"));
    fireEvent.click(screen.getByRole("button", { name: "Replace my progress" }));
    expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY)!).learnedSymbols).toEqual(["v-a", "v-aa"]);
    expect(screen.getByTestId("backup-message")).toHaveTextContent("Progress loaded from the file.");
  });

  it.each([
    ["{broken", "The file is not a valid JSON file."],
    [JSON.stringify({ hello: "world" }), "This is not a Sanskrit Guru progress file."],
    [imported.replace('"v-aa"', '"zz"'), "invalid or impossible progress data"],
  ])("rejects bad files with a clear message: %s", async (text, expected) => {
    renderWithLocale(<ProgressBackup />);
    fireEvent.change(screen.getByTestId("import-progress"), { target: { files: [fileFrom(text)] } });
    await waitFor(() => expect(screen.getByTestId("backup-message")).toHaveAttribute("data-kind", "error"));
    expect(screen.getByTestId("backup-message")).toHaveTextContent(expected);
    expect(screen.queryByTestId("import-preview")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();
  });

  it("is localized in Russian", async () => {
    renderWithLocale(<ProgressBackup />, "ru");
    expect(screen.getByRole("button", { name: "Скачать файл прогресса" })).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("import-progress"), { target: { files: [fileFrom("{")] } });
    await waitFor(() => expect(screen.getByTestId("backup-message")).toHaveTextContent("Это не корректный JSON-файл."));
  });
});
