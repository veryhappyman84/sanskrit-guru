import { describe, expect, it } from "vitest";
import { containsDevanagari, isIastCharset, isScriptId, normalizeSanskrit } from "./script";

describe("script helpers", () => {
  it("detects Devanagari", () => {
    expect(containsDevanagari("योग")).toBe(true);
    expect(containsDevanagari("yoga")).toBe(false);
  });

  it("checks IAST character set", () => {
    expect(isIastCharset("saṃskṛtam")).toBe(true);
    expect(isIastCharset("dharmaḥ | 1")).toBe(true);
    expect(isIastCharset("योग")).toBe(false);
    expect(isIastCharset("shri@")).toBe(false);
    expect(isIastCharset("praüga")).toBe(true);
    expect(isIastCharset("kr" + String.fromCodePoint(0x325) + "ta")).toBe(true);
  });

  it("normalizes to NFC and trims", () => {
    expect(normalizeSanskrit("  gā ")).toBe("gā");
    expect(normalizeSanskrit("gā")).toHaveLength(2);
  });

  it("guards script ids", () => {
    expect(isScriptId("iast")).toBe(true);
    expect(isScriptId("latin")).toBe(false);
  });
});
