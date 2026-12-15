import { describe, expect, it } from "vitest";
import {
  addAICrossCheck,
  aiProvenance,
  isPresentableAsVerified,
  materialProvenanceSchema,
  reviseMaterial,
  type MaterialProvenance,
} from "./provenance";
import { SOURCES, sourceSchema } from "./sources";

const AT = "2026-12-15T00:00:00Z";
const author = { name: "Author A", kind: "human" as const, role: "author" as const };
const reviewer = { name: "Reviewer R", kind: "human" as const, role: "reviewer" as const };

function original(overrides: Partial<MaterialProvenance> = {}): MaterialProvenance {
  return {
    origin: "project_original",
    contributors: [author],
    sources: [],
    license: { id: "project-proprietary" },
    review: { status: "unverified" },
    aiCrossChecks: [],
    revisions: [{ revision: 1, at: AT, by: "Author A", summary: "created" }],
    ...overrides,
  };
}

const verified = (p: MaterialProvenance): MaterialProvenance => ({
  ...p,
  review: { status: "verified", reviewer, reviewedAt: AT, reviewedRevision: p.revisions.length },
});

const valid = (p: unknown) => materialProvenanceSchema.safeParse(p).success;

describe("material provenance (A-006)", () => {
  it("accepts unverified original material", () => {
    expect(valid(original())).toBe(true);
    expect(isPresentableAsVerified(original())).toBe(false);
  });

  it("human-verified material is presentable", () => {
    const p = verified(original());
    expect(valid(p)).toBe(true);
    expect(isPresentableAsVerified(p)).toBe(true);
  });

  it("verification requires reviewer, timestamp and revision", () => {
    expect(valid({ ...original(), review: { status: "verified" } })).toBe(false);
    expect(valid({ ...original(), review: { status: "verified", reviewer, reviewedAt: AT } })).toBe(false);
    expect(valid({ ...original(), review: { status: "rejected", reviewer, reviewedAt: AT, reviewedRevision: 1 } })).toBe(true);
  });

  it("AI cannot verify; AI cross-checks never change review status (owner decision 4)", () => {
    const aiReviewer = { name: "model-x", kind: "ai" as const, role: "reviewer" as const };
    expect(valid({ ...original(), review: { status: "verified", reviewer: aiReviewer, reviewedAt: AT, reviewedRevision: 1 } })).toBe(false);

    const checked = addAICrossCheck(original(), { provider: "mock", model: "m", checkedAt: AT, verdict: "agrees" });
    expect(checked.review.status).toBe("unverified");
    expect(isPresentableAsVerified(checked)).toBe(false);
  });

  it("authors cannot review their own material", () => {
    const self = { ...author, role: "reviewer" as const };
    expect(valid({ ...original(), review: { status: "verified", reviewer: self, reviewedAt: AT, reviewedRevision: 1 } })).toBe(false);
  });

  it("unverified material must not carry reviewer data", () => {
    expect(valid({ ...original(), review: { status: "unverified", reviewer, reviewedAt: AT } })).toBe(false);
  });

  it("revising verified material creates a revision and resets review", () => {
    const p = verified(original());
    const revised = reviseMaterial(p, { by: "Author A", summary: "fixed typo", at: new Date(AT) });
    expect(revised.revisions.map((r) => r.revision)).toEqual([1, 2]);
    expect(revised.review).toEqual({ status: "unverified" });
    expect(isPresentableAsVerified(revised)).toBe(false);
  });

  it("a review that refers to an older revision is invalid", () => {
    const p = verified(original());
    const stale: MaterialProvenance = {
      ...p,
      revisions: [...p.revisions, { revision: 2, at: AT, by: "Author A", summary: "edit" }],
    };
    expect(valid(stale)).toBe(false);
  });

  it("revision numbers must be sequential", () => {
    expect(valid(original({ revisions: [{ revision: 2, at: AT, by: "x", summary: "y" }] }))).toBe(false);
  });

  it("public-domain and licensed material must cite sources and use matching licenses", () => {
    expect(valid(original({ origin: "public_domain", license: { id: "public-domain" } }))).toBe(false);
    const cited = [{ sourceId: "whitney-sanskrit-grammar", locator: "§1", checkedAgainstSource: true }];
    expect(valid(original({ origin: "public_domain", license: { id: "public-domain" }, sources: cited }))).toBe(true);
    expect(valid(original({ origin: "public_domain", license: { id: "CC-BY-4.0" }, sources: cited }))).toBe(false);
    expect(valid(original({ origin: "licensed", license: { id: "CC-BY-SA-4.0" }, sources: cited }))).toBe(true);
    expect(valid(original({ origin: "licensed", license: { id: "unspecified" }, sources: cited }))).toBe(false);
  });

  it("reference-only (copyrighted) works cannot be used as material", () => {
    expect(valid(original({ license: { id: "reference-only" } }))).toBe(false);
  });

  it("developer fixtures cannot be verified", () => {
    expect(valid(verified(original({ origin: "developer_fixture", license: { id: "unspecified" } })))).toBe(false);
  });

  it("AI provenance starts unverified with the AI as contributor", () => {
    const p = aiProvenance("mock:mock-1", new Date(AT));
    expect(valid(p)).toBe(true);
    expect(p.review.status).toBe("unverified");
    expect(p.contributors).toEqual([{ name: "mock:mock-1", kind: "ai", role: "author" }]);
    expect(isPresentableAsVerified(p)).toBe(false);
    expect(valid({ ...p, contributors: [author] })).toBe(false);
  });
});

describe("source registry", () => {
  it("contains exactly the owner-approved references", () => {
    expect(SOURCES.map((s) => s.id).sort()).toEqual([
      "coulson-sanskrit",
      "egenes-introduction",
      "kochergina-uchebnik",
      "macdonell-grammar-students",
      "monier-williams-dictionary",
      "whitney-sanskrit-grammar",
    ]);
    expect(SOURCES.some((s) => /matveev|матвеев/i.test(s.authors.join(" ") + s.title))).toBe(false);
  });

  it("all entries are valid and copyrighted textbooks are reference-only", () => {
    for (const s of SOURCES) expect(sourceSchema.safeParse(s).success).toBe(true);
    for (const id of ["kochergina-uchebnik", "egenes-introduction", "coulson-sanskrit"]) {
      expect(SOURCES.find((s) => s.id === id)!.license).toBe("reference-only");
    }
  });

  it("no bibliography is claimed as confirmed yet", () => {
    expect(SOURCES.every((s) => s.bibliographyConfirmed === false)).toBe(true);
  });
});
