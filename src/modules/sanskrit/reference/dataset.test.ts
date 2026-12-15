import { describe, expect, it } from "vitest";
import { isPresentableAsVerified } from "@/modules/content/provenance";
import { REFERENCE_ENTRIES, groupByReviewBucket, referenceEntrySchema } from "./dataset";

describe("reference dataset (A-005)", () => {
  it("parses and has unique ids", () => {
    const ids = REFERENCE_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(REFERENCE_ENTRIES.length).toBeGreaterThan(0);
  });

  it("separates developer fixtures, AI-generated and human-reviewed entries", () => {
    const g = groupByReviewBucket();
    expect(g.other).toEqual([]);
    expect(g.developer_fixture.every((e) => e.kind === "rule_fixture")).toBe(true);
    expect(g.ai_generated_unreviewed.every((e) => e.kind === "word")).toBe(true);
    // Reviewer is TBD: there are no human-reviewed entries yet, and none may be claimed.
    expect(g.human_reviewed).toEqual([]);
  });

  it("no entry is presented as linguistically verified", () => {
    expect(REFERENCE_ENTRIES.filter((e) => isPresentableAsVerified(e.provenance))).toEqual([]);
  });

  it("AI-generated words cite a registered source but are not marked as checked against it", () => {
    for (const e of REFERENCE_ENTRIES.filter((x) => x.provenance.origin === "ai_generated")) {
      expect(e.provenance.sources.length).toBeGreaterThan(0);
      expect(e.provenance.sources.every((s) => s.checkedAgainstSource === false)).toBe(true);
    }
  });

  it("rejects an entry that claims verification without a human reviewer", () => {
    const entry = structuredClone(REFERENCE_ENTRIES.find((e) => e.kind === "word")!);
    entry.provenance.review = { status: "verified" };
    expect(referenceEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects an entry verified by an AI", () => {
    const entry = structuredClone(REFERENCE_ENTRIES.find((e) => e.kind === "word")!);
    entry.provenance.review = {
      status: "verified",
      reviewer: { name: "some-model", kind: "ai", role: "reviewer" },
      reviewedAt: "2026-12-15T00:00:00Z",
      reviewedRevision: 1,
    };
    expect(referenceEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("rejects a rule fixture disguised as a word and unknown sources", () => {
    const fixture = structuredClone(REFERENCE_ENTRIES.find((e) => e.kind === "rule_fixture")!);
    expect(referenceEntrySchema.safeParse({ ...fixture, kind: "word" }).success).toBe(false);

    const word = structuredClone(REFERENCE_ENTRIES.find((e) => e.kind === "word")!);
    word.provenance.sources = [{ sourceId: "not-registered", checkedAgainstSource: false }];
    expect(referenceEntrySchema.safeParse(word).success).toBe(false);
  });

  it("rejects non-NFC entries", () => {
    const word = structuredClone(REFERENCE_ENTRIES.find((e) => e.iast.includes("ā"))!);
    word.iast = word.iast.normalize("NFD");
    expect(referenceEntrySchema.safeParse(word).success).toBe(false);
  });
});
