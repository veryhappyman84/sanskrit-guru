// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScriptPreview } from "./ScriptPreview";

const labels = { title: "Script preview", caption: "caption", devanagari: "Devanagari", iast: "IAST" };

afterEach(cleanup);

describe("ScriptPreview", () => {
  it("shows Devanagari by default and switches to IAST", () => {
    render(<ScriptPreview words={["योगः", "धर्मः"]} labels={labels} />);

    expect(screen.getByText("योगः")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Devanagari" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "IAST" }));

    expect(screen.getByText("yogaḥ")).toHaveAttribute("lang", "sa-Latn");
    expect(screen.getByText("dharmaḥ")).toBeInTheDocument();
    expect(screen.queryByText("योगः")).not.toBeInTheDocument();
    expect(screen.getByTestId("script-words")).toHaveAttribute("data-script", "iast");
  });
});
