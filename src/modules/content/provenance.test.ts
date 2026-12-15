import { describe, expect, it } from "vitest";
import { aiProvenance, isPresentableAsVerified, type ContentProvenance } from "./provenance";

describe("content provenance", () => {
  it("AI content starts unverified", () => {
    const p = aiProvenance("mock:mock-1", new Date("2026-01-01T00:00:00Z"));
    expect(p.validationStatus).toBe("unverified");
    expect(isPresentableAsVerified(p)).toBe(false);
  });

  it("AI content marked verified without a reviewer is still not presentable", () => {
    const p: ContentProvenance = { ...aiProvenance("x"), validationStatus: "verified" };
    expect(isPresentableAsVerified(p)).toBe(false);
  });

  it("AI content verified by a reviewer is presentable", () => {
    const p: ContentProvenance = {
      ...aiProvenance("x"),
      validationStatus: "verified",
      reviewedBy: "reviewer-1",
      reviewedAt: "2026-01-02T00:00:00Z",
    };
    expect(isPresentableAsVerified(p)).toBe(true);
  });

  it("curated content requires verified status", () => {
    const base: ContentProvenance = {
      source: "curated",
      validationStatus: "in_review",
      producedBy: "author-1",
      producedAt: "2026-01-01T00:00:00Z",
    };
    expect(isPresentableAsVerified(base)).toBe(false);
    expect(isPresentableAsVerified({ ...base, validationStatus: "verified" })).toBe(true);
    expect(isPresentableAsVerified({ ...base, validationStatus: "rejected" })).toBe(false);
  });
});
