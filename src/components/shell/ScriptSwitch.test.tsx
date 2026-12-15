// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SanskritText } from "@/components/sanskrit/SanskritText";
import { SCRIPT_STORAGE_KEY, __resetStoresForTests } from "@/components/providers/stores";
import { renderWithLocale, resetBrowserState } from "@/components/test-utils";
import { ScriptSwitch } from "./ScriptSwitch";

beforeEach(resetBrowserState);
afterEach(cleanup);

const Demo = () => (
  <>
    <ScriptSwitch />
    <SanskritText deva="योगः" iast="yogaḥ" />
  </>
);

describe("script switching", () => {
  it("defaults to Devanagari and switches to IAST with lang tags", () => {
    renderWithLocale(<Demo />);
    expect(screen.getByText("योगः")).toHaveAttribute("lang", "sa-Deva");
    fireEvent.click(screen.getByRole("button", { name: "IAST" }));
    expect(screen.getByText("yogaḥ")).toHaveAttribute("lang", "sa-Latn");
    expect(screen.queryByText("योगः")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "IAST" })).toHaveAttribute("aria-pressed", "true");
  });

  it("remembers the choice in this browser", () => {
    renderWithLocale(<Demo />);
    fireEvent.click(screen.getByRole("button", { name: "IAST" }));
    expect(window.localStorage.getItem(SCRIPT_STORAGE_KEY)).toBe("iast");
    cleanup();
    __resetStoresForTests(); // simulate a page reload
    renderWithLocale(<Demo />);
    expect(screen.getByText("yogaḥ")).toBeInTheDocument();
  });

  it("ignores an invalid stored value", () => {
    window.localStorage.setItem(SCRIPT_STORAGE_KEY, "klingon");
    renderWithLocale(<Demo />);
    expect(screen.getByText("योगः")).toBeInTheDocument();
  });

  it("is localized (Russian labels)", () => {
    renderWithLocale(<ScriptSwitch />, "ru");
    expect(screen.getByRole("group", { name: "Показывать санскрит" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Деванагари" })).toBeInTheDocument();
  });

  it("is operable with the keyboard (buttons are focusable)", () => {
    renderWithLocale(<Demo />);
    const iast = screen.getByRole("button", { name: "IAST" });
    iast.focus();
    expect(iast).toHaveFocus();
  });
});
