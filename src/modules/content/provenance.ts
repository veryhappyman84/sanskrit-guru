/**
 * Material provenance model (audit A-006).
 *
 * Every piece of educational material carries a provenance record that states
 * where it came from, who made it, under which license, how it was reviewed,
 * and how it changed over time. The same rules are enforced in SQL
 * (supabase/migrations) and here (zod schema + helpers).
 *
 * Key rules
 * - "verified" can only come from a HUMAN reviewer who is not an author.
 * - AI cross-checks are recorded separately and never change review status (owner decision 4).
 * - Public-domain / licensed material must cite at least one registered source.
 * - Any content change creates a new revision and resets review to "unverified".
 */
import { z } from "@/modules/config/zod";

export const MATERIAL_ORIGINS = [
  /** Written by the project's own authors. */
  "project_original",
  /** Taken from a public-domain work (e.g. a 19th-century grammar). */
  "public_domain",
  /** Taken from a work under a compatible open license. */
  "licensed",
  /** Produced by an AI model. */
  "ai_generated",
  /** Synthetic test input that exercises mechanical rules; not an educational claim. */
  "developer_fixture",
] as const;
export type MaterialOrigin = (typeof MATERIAL_ORIGINS)[number];

export const REVIEW_STATUSES = ["unverified", "in_review", "verified", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
/** Kept for backwards compatibility with Stage 00 naming. */
export type ValidationStatus = ReviewStatus;

export const LICENSE_IDS = [
  "public-domain",
  "CC0-1.0",
  "CC-BY-4.0",
  "CC-BY-SA-4.0",
  /** The project's own material. */
  "project-proprietary",
  /** Copyrighted work used only as a methodological reference; nothing reproduced. */
  "reference-only",
  /** No license determined (AI output, fixtures). Never publishable as third-party material. */
  "unspecified",
] as const;
export type LicenseId = (typeof LICENSE_IDS)[number];

const isoDateTime = z.iso.datetime({ offset: true });

export const contributorSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(["human", "ai"]),
  role: z.enum(["author", "editor", "translator", "reviewer"]),
});
export type Contributor = z.infer<typeof contributorSchema>;

export const sourceCitationSchema = z.object({
  /** Id in the source registry (src/modules/content/sources.ts). */
  sourceId: z.string().min(1),
  /** Page, section, paragraph or dictionary entry. */
  locator: z.string().min(1).optional(),
  /** True only after someone compared the material with the cited source. */
  checkedAgainstSource: z.boolean(),
});
export type SourceCitation = z.infer<typeof sourceCitationSchema>;

export const aiCrossCheckSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  checkedAt: isoDateTime,
  verdict: z.enum(["agrees", "disagrees", "uncertain"]),
  notes: z.string().optional(),
});
export type AICrossCheck = z.infer<typeof aiCrossCheckSchema>;

export const revisionSchema = z.object({
  revision: z.number().int().positive(),
  at: isoDateTime,
  by: z.string().min(1),
  summary: z.string().min(1),
});
export type Revision = z.infer<typeof revisionSchema>;

export const reviewSchema = z.object({
  status: z.enum(REVIEW_STATUSES),
  reviewer: contributorSchema.optional(),
  reviewedAt: isoDateTime.optional(),
  /** Revision number the review applies to. */
  reviewedRevision: z.number().int().positive().optional(),
  notes: z.string().optional(),
});
export type Review = z.infer<typeof reviewSchema>;

export const materialProvenanceSchema = z
  .object({
    origin: z.enum(MATERIAL_ORIGINS),
    contributors: z.array(contributorSchema).min(1),
    sources: z.array(sourceCitationSchema),
    license: z.object({ id: z.enum(LICENSE_IDS), note: z.string().optional() }),
    review: reviewSchema,
    aiCrossChecks: z.array(aiCrossCheckSchema),
    revisions: z.array(revisionSchema).min(1),
  })
  .superRefine((p, ctx) => {
    const fail = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: "custom", message, path });

    // Review integrity
    const decided = p.review.status === "verified" || p.review.status === "rejected";
    if (decided) {
      if (!p.review.reviewer || !p.review.reviewedAt || !p.review.reviewedRevision) {
        fail("verified/rejected requires reviewer, reviewedAt and reviewedRevision", ["review"]);
      } else {
        if (p.review.reviewer.kind !== "human") fail("only a human can verify or reject", ["review", "reviewer"]);
        if (p.review.reviewer.role !== "reviewer") fail("reviewer must have role 'reviewer'", ["review", "reviewer"]);
        const authors = p.contributors.filter((c) => c.role !== "reviewer").map((c) => c.name);
        if (authors.includes(p.review.reviewer.name)) fail("authors cannot review their own material", ["review", "reviewer"]);
      }
    } else if (p.review.reviewer || p.review.reviewedAt || p.review.reviewedRevision) {
      fail("unverified/in_review must not carry reviewer data", ["review"]);
    }

    // Origin rules
    if (p.origin === "public_domain" || p.origin === "licensed") {
      if (p.sources.length === 0) fail(`${p.origin} material must cite a source`, ["sources"]);
      if (p.origin === "public_domain" && p.license.id !== "public-domain")
        fail("public_domain material must use license 'public-domain'", ["license"]);
      if (p.origin === "licensed" && !["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"].includes(p.license.id))
        fail("licensed material requires an open license id", ["license"]);
    }
    if (p.origin === "ai_generated" && !p.contributors.some((c) => c.kind === "ai")) {
      fail("ai_generated material must list the AI contributor", ["contributors"]);
    }
    if (p.origin === "developer_fixture" && p.review.status === "verified") {
      fail("developer fixtures are not linguistic claims and cannot be verified", ["review", "status"]);
    }
    if (p.license.id === "reference-only") {
      fail("reference-only works may be cited but not used as material", ["license"]);
    }

    // Revisions: 1..n, strictly increasing
    p.revisions.forEach((r, i) => {
      if (r.revision !== i + 1) fail("revisions must be numbered 1..n in order", ["revisions", i]);
    });
    const current = p.revisions.length;
    if (decided && p.review.reviewedRevision !== undefined && p.review.reviewedRevision !== current) {
      fail("review applies to an older revision; content changed after review", ["review", "reviewedRevision"]);
    }
  });

export type MaterialProvenance = z.infer<typeof materialProvenanceSchema>;

/**
 * Only human-verified, current-revision material may be presented as
 * authoritative. AI cross-checks never count as verification.
 */
export function isPresentableAsVerified(p: MaterialProvenance): boolean {
  return (
    materialProvenanceSchema.safeParse(p).success &&
    p.review.status === "verified" &&
    p.review.reviewer?.kind === "human" &&
    p.origin !== "developer_fixture"
  );
}

/**
 * Record a content change: append a revision and reset review status.
 * Mirrors the SQL trigger `review_guard` (A-002).
 */
export function reviseMaterial(
  p: MaterialProvenance,
  change: { by: string; summary: string; at?: Date },
): MaterialProvenance {
  return {
    ...p,
    review: { status: "unverified" },
    revisions: [
      ...p.revisions,
      {
        revision: p.revisions.length + 1,
        at: (change.at ?? new Date()).toISOString(),
        by: change.by,
        summary: change.summary,
      },
    ],
  };
}

/** Attach an AI cross-check. Review status is deliberately left unchanged. */
export function addAICrossCheck(p: MaterialProvenance, check: AICrossCheck): MaterialProvenance {
  return { ...p, aiCrossChecks: [...p.aiCrossChecks, check] };
}

/** Provenance for fresh AI output: origin ai_generated, unverified, revision 1. */
export function aiProvenance(producedBy: string, now: Date = new Date()): MaterialProvenance & {
  origin: "ai_generated";
} {
  const at = now.toISOString();
  return {
    origin: "ai_generated",
    contributors: [{ name: producedBy, kind: "ai", role: "author" }],
    sources: [],
    license: { id: "unspecified" },
    review: { status: "unverified" },
    aiCrossChecks: [],
    revisions: [{ revision: 1, at, by: producedBy, summary: "generated" }],
  };
}
