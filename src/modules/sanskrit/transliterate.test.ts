import { describe, expect, it } from "vitest";
import {
  devanagariToIast,
  devanagariToIastDetailed,
  iastToDevanagari,
  iastToDevanagariDetailed,
  type TransliterationIssueCode,
} from "./transliterate";
import { REFERENCE_ENTRIES } from "./reference/dataset";

// Invisible / combining characters spelled out explicitly for auditability.
const U = (cp: number) => String.fromCodePoint(cp);
const VIRAMA = U(0x094d);
const NUKTA = U(0x093c);
const ZWNJ = U(0x200c);
const COMBINING_MACRON = U(0x0304);
const COMBINING_DOT_BELOW = U(0x0323);
const RING_BELOW = U(0x0325);
const UDATTA = U(0x0951);

const codes = (r: { issues: Array<{ code: TransliterationIssueCode }> }) => r.issues.map((i) => i.code);

describe("reference dataset round trip (A-005 entries)", () => {
  it.each(REFERENCE_ENTRIES.map((e) => [e.id, e.devanagari, e.iast] as const))(
    "%s: %s ⇄ %s",
    (_id, deva, iast) => {
      const fwd = devanagariToIastDetailed(deva);
      expect(fwd.output).toBe(iast);
      expect(fwd.reversible).toBe(true);
      expect(iastToDevanagari(iast)).toBe(deva);
    },
  );
});

describe("basic rules", () => {
  it("inherent vowel and virāma", () => {
    expect(devanagariToIast("क")).toBe("ka");
    expect(devanagariToIast("क" + VIRAMA)).toBe("k");
    expect(iastToDevanagari("k")).toBe("क" + VIRAMA);
    expect(iastToDevanagari("kta")).toBe("क" + VIRAMA + "त");
  });

  it("aspirated digraphs win over single letters in IAST input", () => {
    expect(iastToDevanagari("bha")).toBe("भ");
    expect(iastToDevanagari("ṭha")).toBe("ठ");
  });

  it("daṇḍa and double daṇḍa", () => {
    expect(devanagariToIast("रामः । ॥")).toBe("rāmaḥ | ||");
    expect(iastToDevanagari("rāmaḥ | ||")).toBe("रामः । ॥");
  });

  it("candrabindu", () => {
    const r = devanagariToIastDetailed("हँ");
    expect(r.output).toBe("ham" + U(0x0310));
    expect(r.reversible).toBe(true);
    expect(iastToDevanagari(r.output)).toBe("हँ");
  });

  it("empty input", () => {
    expect(devanagariToIastDetailed("")).toEqual({ output: "", issues: [], reversible: true });
    expect(iastToDevanagariDetailed("")).toEqual({ output: "", issues: [], reversible: true });
  });
});

describe("A-003 digits (bidirectional)", () => {
  it("Devanagari digits ⇄ ASCII by default and round-trip", () => {
    const fwd = devanagariToIastDetailed("श्लोकः १२०");
    expect(fwd.output).toBe("ślokaḥ 120");
    expect(fwd.reversible).toBe(true);
    expect(iastToDevanagari(fwd.output)).toBe("श्लोकः १२०");
  });

  it("digit options", () => {
    expect(devanagariToIast("१२", { digits: "preserve" })).toBe("१२");
    expect(iastToDevanagari("12", { digits: "ascii" })).toBe("12");
  });

  it("ASCII digits inside Devanagari are kept but flagged lossy", () => {
    const r = devanagariToIastDetailed("अध्यायः 3");
    expect(r.output).toBe("adhyāyaḥ 3");
    expect(codes(r)).toEqual(["ascii_digit_in_devanagari"]);
    expect(r.reversible).toBe(false);
  });

  it("digit after a final consonant gets a virāma before it", () => {
    expect(iastToDevanagari("k1")).toBe("क" + VIRAMA + "१");
  });
});

describe("A-003 Om", () => {
  it("ॐ → oṃ is flagged lossy (reads back as ओं)", () => {
    const r = devanagariToIastDetailed("ॐ");
    expect(r.output).toBe("oṃ");
    expect(codes(r)).toEqual(["om_sign_lossy"]);
    expect(r.reversible).toBe(false);
    expect(iastToDevanagari("oṃ")).toBe("ओं");
  });

  it("ओं (spelled out) is reversible", () => {
    const r = devanagariToIastDetailed("ओं");
    expect(r.output).toBe("oṃ");
    expect(r.reversible).toBe(true);
  });

  it("IAST oṃ is never forced into the ॐ sign", () => {
    expect(iastToDevanagari("oṃ namaḥ")).not.toContain("ॐ");
  });
});

describe("A-003 Unicode normalization", () => {
  it("decomposed IAST input is NFC-normalized", () => {
    expect(iastToDevanagari("ga" + COMBINING_MACRON)).toBe("गा");
    expect(iastToDevanagari("sa" + "m" + COMBINING_DOT_BELOW + "skr" + COMBINING_DOT_BELOW + "tam")).toBe("संस्कृतम्");
  });

  it("anusvāra alternatives ṃ and ṁ both map to ं", () => {
    expect(iastToDevanagari("saṁskṛtam")).toBe(iastToDevanagari("saṃskṛtam"));
  });

  it("ISO 15919 r̥ / l̥ are accepted as vocalic r / l", () => {
    expect(iastToDevanagari("kr" + RING_BELOW + "ta")).toBe("कृत");
    expect(iastToDevanagari("pitr" + RING_BELOW + COMBINING_MACRON + "n")).toBe("पितॄन्");
  });

  it("precomposed nukta letters are decomposed by NFC and reported, not converted", () => {
    const qa = U(0x0958); // क़ (composition exclusion → क + nukta)
    const r = devanagariToIastDetailed(qa + "लम");
    expect(r.output).toBe("क" + NUKTA + "lama");
    expect(codes(r)).toEqual(["nukta_not_supported"]);
    expect(r.reversible).toBe(false);
  });

  it("zero-width non-joiner is removed and flagged", () => {
    const r = devanagariToIastDetailed("क" + VIRAMA + ZWNJ + "ष");
    expect(r.output).toBe("kṣa");
    expect(codes(r)).toEqual(["zero_width_removed"]);
  });

  it("upper-case IAST is folded and flagged", () => {
    const r = iastToDevanagariDetailed("Yoga");
    expect(r.output).toBe("योग");
    expect(codes(r)).toEqual(["case_folded"]);
  });
});

describe("A-003 ambiguous sequences", () => {
  it("a + i / a + u hiatus uses a diaeresis and round-trips", () => {
    const r1 = devanagariToIastDetailed("प्रउग");
    expect(r1.output).toBe("pra" + "ü" + "ga");
    expect(codes(r1)).toEqual(["hiatus_diaeresis"]);
    expect(r1.reversible).toBe(true);
    expect(iastToDevanagari(r1.output)).toBe("प्रउग");

    const r2 = devanagariToIastDetailed("अइ");
    expect(r2.output).toBe("a" + "ï");
    expect(iastToDevanagari(r2.output)).toBe("अइ");
  });

  it("plain 'ai'/'au' in IAST are diphthongs by convention", () => {
    expect(iastToDevanagari("prauga")).toBe("प्रौग");
    expect(iastToDevanagari("kai")).toBe("कै");
  });

  it("long ā + i is not a hiatus case", () => {
    const r = devanagariToIastDetailed("आइ");
    expect(r.output).toBe("āi");
    expect(r.issues).toEqual([]);
  });

  it("word boundary resets hiatus detection", () => {
    expect(devanagariToIast("क इ")).toBe("ka i");
  });

  it("C + virāma + ह is flagged as lossy (IAST 'kh' reads back as ख)", () => {
    const r = devanagariToIastDetailed("वाक्हरि");
    expect(r.output).toBe("vākhari");
    expect(codes(r)).toEqual(["ambiguous_aspirate_cluster"]);
    expect(r.reversible).toBe(false);
    expect(iastToDevanagari(r.output)).not.toBe("वाक्हरि");
  });

  it("non-aspirable consonant + ह is not ambiguous", () => {
    const r = devanagariToIastDetailed("ब्रह्म");
    expect(r.output).toBe("brahma");
    expect(r.reversible).toBe(true);
  });

  it("malformed consonant + virāma + independent vowel is flagged", () => {
    const r = devanagariToIastDetailed("क" + VIRAMA + "अ");
    expect(codes(r)).toEqual(["independent_vowel_after_virama"]);
  });
});

describe("A-003 unsupported input is passed through, never forced", () => {
  it("Vedic accents", () => {
    const r = devanagariToIastDetailed("अ" + UDATTA + "ग्निम्");
    expect(r.output).toBe("a" + UDATTA + "gnim");
    expect(codes(r)).toEqual(["vedic_mark_not_supported"]);
  });

  it("orphan vowel sign", () => {
    const r = devanagariToIastDetailed("ि");
    expect(r.output).toBe("ि");
    expect(codes(r)).toEqual(["orphan_sign"]);
  });

  it("non-Devanagari letters in Devanagari input", () => {
    const r = devanagariToIastDetailed("योग yoga");
    expect(r.output).toBe("yoga yoga");
    expect(r.issues.every((i) => i.code === "unsupported_character")).toBe(true);
    expect(r.issues).toHaveLength(4);
  });

  it("non-IAST Latin letters in IAST input", () => {
    const r = iastToDevanagariDetailed("xa");
    expect(r.output).toBe("xअ");
    expect(codes(r)).toEqual(["unsupported_character"]);
    expect(r.reversible).toBe(false);
  });

  it("issue indices point into the NFC input", () => {
    const r = devanagariToIastDetailed("नमः ॐ");
    expect(r.issues[0]).toMatchObject({ code: "om_sign_lossy", index: 4, text: "ॐ" });
  });
});

describe("property: reversible ⇒ exact round trip", () => {
  // Deterministic PRNG (mulberry32) so failures are reproducible.
  function rng(seed: number) {
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const C = "कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह";
  const V = "अआइईउऊऋॠऌॡएऐओऔ";
  const S = ["", "", "ा", "ि", "ी", "ु", "ू", "ृ", "े", "ै", "ो", "ौ"];
  const M = ["", "", "", "ं", "ः"];

  it("holds for 3000 generated strings", () => {
    const rand = rng(42);
    const pick = <T,>(xs: ArrayLike<T>): T => xs[Math.floor(rand() * xs.length)]!;
    let reversibleCount = 0;

    for (let n = 0; n < 3000; n++) {
      let word = "";
      const syllables = 1 + Math.floor(rand() * 4);
      for (let s = 0; s < syllables; s++) {
        const r = rand();
        if (r < 0.15) word += pick(V);
        else if (r < 0.3) word += pick(C) + VIRAMA + pick(C) + pick(S);
        else word += pick(C) + pick(S);
        word += pick(M);
      }
      if (rand() < 0.1) word += pick(C) + VIRAMA;
      if (rand() < 0.1) word += " " + pick(["१", "२०", "।"]);

      const fwd = devanagariToIastDetailed(word);
      if (fwd.reversible) {
        reversibleCount++;
        expect(iastToDevanagari(fwd.output), `seed case ${n}: ${word}`).toBe(word);
      } else {
        expect(fwd.issues.length).toBeGreaterThan(0);
      }
    }
    expect(reversibleCount).toBeGreaterThan(2500);
  });
});
