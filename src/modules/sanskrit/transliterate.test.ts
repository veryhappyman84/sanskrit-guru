import { describe, expect, it } from "vitest";
import { devanagariToIast, iastToDevanagari } from "./transliterate";

/**
 * Reference pairs. Each pair is a standard IAST rendering of common Sanskrit
 * words; they test the conversion rules, not linguistic correctness.
 */
const PAIRS: Array<[string, string]> = [
  ["नमस्ते", "namaste"],
  ["संस्कृतम्", "saṃskṛtam"],
  ["धर्मः", "dharmaḥ"],
  ["योगः", "yogaḥ"],
  ["कृष्ण", "kṛṣṇa"],
  ["गीता", "gītā"],
  ["ऋषि", "ṛṣi"],
  ["ज्ञानम्", "jñānam"],
  ["शान्तिः", "śāntiḥ"],
  ["अहम्", "aham"],
  ["ऐरावत", "airāvata"],
  ["औषधम्", "auṣadham"],
  ["पितॄन्", "pitṝn"],
  ["क्षत्रिय", "kṣatriya"],
  ["सोऽहम्", "so'ham"],
];

describe("devanagariToIast", () => {
  it.each(PAIRS)("%s → %s", (deva, iast) => {
    expect(devanagariToIast(deva)).toBe(iast);
  });

  it("handles inherent vowel at word end and virāma", () => {
    expect(devanagariToIast("क")).toBe("ka");
    expect(devanagariToIast("क्")).toBe("k");
  });

  it("converts daṇḍa, digits and keeps spaces", () => {
    expect(devanagariToIast("रामः । १२३")).toBe("rāmaḥ | 123");
    expect(devanagariToIast("॥")).toBe("||");
  });

  it("converts candrabindu and oṃ", () => {
    expect(devanagariToIast("ॐ")).toBe("oṃ");
    expect(devanagariToIast("हँ")).toBe("ham̐");
  });

  it("passes unknown characters through", () => {
    expect(devanagariToIast("abc")).toBe("abc");
    expect(devanagariToIast("")).toBe("");
  });
});

describe("iastToDevanagari", () => {
  it.each(PAIRS)("%s ← %s", (deva, iast) => {
    expect(iastToDevanagari(iast)).toBe(deva);
  });

  it("adds virāma to a final consonant and inside clusters", () => {
    expect(iastToDevanagari("k")).toBe("क्");
    expect(iastToDevanagari("kta")).toBe("क्त");
  });

  it("prefers aspirated digraphs over single letters", () => {
    expect(iastToDevanagari("bha")).toBe("भ");
    expect(iastToDevanagari("ṭha")).toBe("ठ");
  });

  it("accepts ṁ as an alternative for anusvāra", () => {
    expect(iastToDevanagari("saṁskṛtam")).toBe("संस्कृतम्");
  });

  it("is case-insensitive and handles decomposed input via NFC", () => {
    expect(iastToDevanagari("Yoga")).toBe("योग");
    // "ā" written as a + combining macron (U+0304)
    expect(iastToDevanagari("gā")).toBe("गा");
  });

  it("round-trips the reference pairs", () => {
    for (const [deva] of PAIRS) {
      expect(iastToDevanagari(devanagariToIast(deva))).toBe(deva);
    }
  });
});
