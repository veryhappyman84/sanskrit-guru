/**
 * Content provenance keeps reviewed teaching material strictly separate from
 * AI-generated material. Every piece of learner-facing Sanskrit content carries
 * one of these records.
 */

export type ContentSource =
  /** Written by the project's authors / reviewers. */
  | "curated"
  /** Produced by an AI provider. Never shown as verified without human review. */
  | "ai_generated";

export type ValidationStatus =
  /** Nobody has checked it yet. Default for all AI output. */
  | "unverified"
  /** A reviewer is checking it. */
  | "in_review"
  /** A qualified reviewer approved the linguistic content. */
  | "verified"
  /** Rejected: must not be shown to learners. */
  | "rejected";

export interface ContentProvenance {
  source: ContentSource;
  validationStatus: ValidationStatus;
  /** Provider/model for AI content; author id for curated content. */
  producedBy: string;
  producedAt: string; // ISO-8601
  reviewedBy?: string;
  reviewedAt?: string;
}

/** Pronunciation claims need separate evidence (audio testing). Default: not verified. */
export type PronunciationStatus = "not_verified" | "verified_by_reviewer";

export function aiProvenance(producedBy: string, now: Date = new Date()): ContentProvenance & {
  source: "ai_generated";
} {
  return {
    source: "ai_generated",
    validationStatus: "unverified",
    producedBy,
    producedAt: now.toISOString(),
  };
}

/**
 * Only verified content may be presented as authoritative learning material.
 * AI content can become verified only through an explicit human review.
 */
export function isPresentableAsVerified(p: ContentProvenance): boolean {
  if (p.validationStatus !== "verified") return false;
  if (p.source === "ai_generated") return Boolean(p.reviewedBy && p.reviewedAt);
  return true;
}
