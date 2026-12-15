import { describe, expect, it } from "vitest";
import { materialProvenanceSchema, isPresentableAsVerified } from "@/modules/content/provenance";
import { getSource } from "@/modules/content/sources";
import { devanagariToIast, iastToDevanagari } from "@/modules/sanskrit";
import {
  ALL_SYMBOLS,
  CONJUNCTS,
  CONSONANTS,
  CONSONANT_GROUPS,
  DIGITS,
  DOTTED_CIRCLE,
  SPECIAL_SIGNS,
  VOWELS,
  VOWEL_SIGNS,
  consonantsInGroup,
  getSymbol,
  syllablesFor,
} from "./alphabet";
import { LESSONS } from "./lessons";

describe("dataset completeness (D01.1)", () => {
  it("has 14 vowels, 33 consonants, 13 vowel signs, 6 special signs, 10 digits, 12 conjuncts", () => {
    expect(VOWELS).toHaveLength(14);
    expect(CONSONANTS).toHaveLength(33);
    expect(VOWEL_SIGNS).toHaveLength(13);
    expect(SPECIAL_SIGNS.map((s) => s.role).sort()).toEqual(["anusvara", "avagraha", "candrabindu", "om", "virama", "visarga"]);
    expect(DIGITS.map((d) => d.value)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(CONJUNCTS).toHaveLength(12);
    expect(ALL_SYMBOLS).toHaveLength(14 + 33 + 13 + 6 + 10 + 12);
  });

  it("distinguishes common and rare vowels", () => {
    expect(VOWELS.filter((v) => v.frequency === "rare").map((v) => v.iast)).toEqual(["ṝ", "ḷ", "ḹ"]);
  });

  it("groups consonants into the traditional classes in alphabet order", () => {
    expect(CONSONANT_GROUPS.map((g) => consonantsInGroup(g).length)).toEqual([5, 5, 5, 5, 5, 4, 4]);
    expect(CONSONANTS.map((c) => c.text).join("")).toBe("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह");
    for (const g of ["velar", "palatal", "retroflex", "dental", "labial"] as const) {
      expect(consonantsInGroup(g).map((c) => c.manner)).toEqual([
        "voiceless_unaspirated", "voiceless_aspirated", "voiced_unaspirated", "voiced_aspirated", "nasal",
      ]);
    }
  });

  it("every vowel except a has a vowel sign, linked both ways", () => {
    for (const v of VOWELS) {
      if (v.id === "v-a") expect(v.matraId).toBeNull();
      else expect(getSymbol(v.matraId!)).toMatchObject({ category: "vowel_sign", vowelId: v.id, iast: v.iast });
    }
  });
});

describe("uniqueness and stable ids", () => {
  it("ids are unique and follow the id scheme", () => {
    const ids = ALL_SYMBOLS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of ALL_SYMBOLS) expect(s.id).toMatch(/^(v|c|m|s|d|j)-[a-z0-9]+$/);
  });

  it("Unicode text is unique within each category", () => {
    for (const cat of ["vowel", "consonant", "vowel_sign", "special", "digit", "conjunct"]) {
      const texts = ALL_SYMBOLS.filter((s) => s.category === cat).map((s) => s.text);
      expect(new Set(texts).size, cat).toBe(texts.length);
    }
  });

  it("all lesson symbol ids exist and every symbol is in exactly one lesson", () => {
    const all = LESSONS.flatMap((l) => l.symbolIds);
    for (const id of all) expect(getSymbol(id), id).toBeDefined();
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(ALL_SYMBOLS.length);
  });
});

describe("Unicode and IAST consistency", () => {
  it("text is NFC, in the Devanagari block, and code points match", () => {
    for (const s of ALL_SYMBOLS) {
      expect(s.text, s.id).toBe(s.text.normalize("NFC"));
      expect(s.iast, s.id).toBe(s.iast.normalize("NFC"));
      expect([...s.text].every((c) => /[ऀ-ॿ]/u.test(c)), s.id).toBe(true);
      expect(s.codepoints).toEqual([...s.text].map((c) => "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")));
    }
  });

  it("vowels, consonants, digits, conjuncts and oṃ match the transliterator", () => {
    for (const s of [...VOWELS, ...CONSONANTS, ...DIGITS, ...CONJUNCTS, ...SPECIAL_SIGNS.filter((x) => x.role === "om")]) {
      expect(devanagariToIast(s.text), s.id).toBe(s.iast);
    }
  });

  it("IAST converts back to the same letters (except the lossy ॐ sign)", () => {
    for (const s of [...VOWELS, ...CONSONANTS, ...DIGITS, ...CONJUNCTS]) {
      expect(iastToDevanagari(s.iast), s.id).toBe(s.text);
    }
    expect(iastToDevanagari("oṃ")).toBe("ओं");
  });

  it("vowel signs and marks are consistent with the transliterator on क", () => {
    for (const m of VOWEL_SIGNS) expect(devanagariToIast("क" + m.text), m.id).toBe("k" + m.iast);
    const sign = (r: string) => SPECIAL_SIGNS.find((s) => s.role === r)!;
    expect(devanagariToIast("क" + sign("anusvara").text)).toBe("ka" + sign("anusvara").iast);
    expect(devanagariToIast("क" + sign("visarga").text)).toBe("ka" + sign("visarga").iast);
    expect(devanagariToIast("क" + sign("candrabindu").text)).toBe("ka" + sign("candrabindu").iast);
    expect(devanagariToIast("क" + sign("virama").text)).toBe("k");
    expect(devanagariToIast("सो" + sign("avagraha").text + "हम्")).toBe("so'ham");
  });

  it("dependent signs are displayed on a dotted circle", () => {
    for (const m of VOWEL_SIGNS) expect(m.display).toBe(DOTTED_CIRCLE + m.text);
  });

  it("conjunct components are consonants whose roots compose the IAST", () => {
    for (const j of CONJUNCTS) {
      const roots = j.components.map((id) => {
        const c = getSymbol(id);
        expect(c?.category, `${j.id}:${id}`).toBe("consonant");
        return (c as { root: string }).root;
      });
      expect(roots.join("") + "a").toBe(j.iast);
    }
  });

  it("syllable tables combine a consonant with all 13 signs", () => {
    const ka = syllablesFor(CONSONANTS[0]!);
    expect(ka).toHaveLength(14);
    for (const s of ka) expect(devanagariToIast(s.text)).toBe(s.iast);
  });
});

describe("localization and provenance (D01.7)", () => {
  it("every symbol has non-empty English and Russian texts", () => {
    for (const s of ALL_SYMBOLS) {
      for (const field of [s.name, s.explanation, s.pronunciation]) {
        expect(field.en.trim().length, s.id).toBeGreaterThan(0);
        expect(field.ru.trim().length, s.id).toBeGreaterThan(0);
      }
      expect(/[а-яё]/i.test(s.explanation.ru), s.id).toBe(true);
    }
  });

  it("all explanatory content is AI-generated, unverified, with valid registered sources", () => {
    for (const s of ALL_SYMBOLS) {
      expect(materialProvenanceSchema.safeParse(s.provenance).success).toBe(true);
      expect(s.provenance.origin).toBe("ai_generated");
      expect(isPresentableAsVerified(s.provenance)).toBe(false);
      for (const src of s.provenance.sources) {
        expect(getSource(src.sourceId)).toBeDefined();
        expect(src.checkedAgainstSource).toBe(false);
      }
    }
  });

  it("pronunciation texts never claim verification", () => {
    for (const s of ALL_SYMBOLS) {
      expect(s.pronunciation.en).not.toMatch(/\bverified pronunciation\b(?! guide)/i);
      expect(s.pronunciation.en.toLowerCase()).not.toContain("correct pronunciation");
    }
    for (const s of ALL_SYMBOLS.filter((x) => x.category !== "digit" && x.id !== "s-avagraha")) {
      expect(s.pronunciation.en, s.id).toContain("not a verified pronunciation guide");
    }
  });
});
