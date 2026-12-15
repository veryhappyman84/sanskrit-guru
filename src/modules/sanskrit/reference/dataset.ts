/**
 * Linguistic reference dataset (audit A-005).
 *
 * Entries are grouped strictly by how they were produced and reviewed:
 * - developer fixtures: synthetic strings that exercise conversion rules
 * - AI-generated: real-language claims produced by an AI (including the AI coding agent)
 * - human-reviewed: entries verified by a named human reviewer (none yet — reviewer TBD)
 *
 * Nothing here is "linguistically verified" unless review.status === "verified"
 * by a human reviewer, which the provenance schema enforces.
 */
import { z } from "@/modules/config/zod";
import { materialProvenanceSchema, type MaterialProvenance } from "@/modules/content/provenance";
import { getSource } from "@/modules/content/sources";
import raw from "./entries.json";

export const referenceEntrySchema = z
  .object({
    id: z.string().regex(/^ref-[wf]\d{3}$/),
    kind: z.enum(["word", "rule_fixture"]),
    devanagari: z.string().min(1),
    iast: z.string().min(1),
    note: z.string().optional(),
    provenance: materialProvenanceSchema,
  })
  .superRefine((e, ctx) => {
    if (e.devanagari !== e.devanagari.normalize("NFC") || e.iast !== e.iast.normalize("NFC")) {
      ctx.addIssue({ code: "custom", message: "entries must be NFC-normalized", path: ["devanagari"] });
    }
    const origin = e.provenance.origin;
    if (e.kind === "rule_fixture" && origin !== "developer_fixture") {
      ctx.addIssue({ code: "custom", message: "rule fixtures must have origin developer_fixture", path: ["provenance"] });
    }
    if (e.kind === "word" && origin === "developer_fixture") {
      ctx.addIssue({ code: "custom", message: "words are lexical claims, not fixtures", path: ["provenance"] });
    }
    for (const s of e.provenance.sources) {
      if (!getSource(s.sourceId)) {
        ctx.addIssue({ code: "custom", message: `unknown source ${s.sourceId}`, path: ["provenance", "sources"] });
      }
    }
  });

export type ReferenceEntry = z.infer<typeof referenceEntrySchema>;

export const referenceDatasetSchema = z.object({
  schemaVersion: z.literal(1),
  description: z.string(),
  entries: z.array(referenceEntrySchema).min(1),
});

/** Parsed at import time: an invalid dataset fails the build and every test run. */
export const REFERENCE_DATASET = referenceDatasetSchema.parse(raw);
export const REFERENCE_ENTRIES: readonly ReferenceEntry[] = REFERENCE_DATASET.entries;

export type ReviewBucket = "developer_fixture" | "ai_generated_unreviewed" | "human_reviewed" | "other";

export function reviewBucket(p: MaterialProvenance): ReviewBucket {
  if (p.review.status === "verified" && p.review.reviewer?.kind === "human") return "human_reviewed";
  if (p.origin === "developer_fixture") return "developer_fixture";
  if (p.origin === "ai_generated") return "ai_generated_unreviewed";
  return "other";
}

export function groupByReviewBucket(entries: readonly ReferenceEntry[] = REFERENCE_ENTRIES) {
  const groups: Record<ReviewBucket, ReferenceEntry[]> = {
    developer_fixture: [],
    ai_generated_unreviewed: [],
    human_reviewed: [],
    other: [],
  };
  for (const e of entries) groups[reviewBucket(e.provenance)].push(e);
  return groups;
}
