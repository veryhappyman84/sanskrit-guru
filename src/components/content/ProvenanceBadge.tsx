"use client";

import Link from "next/link";
import { useDict, useHref } from "@/components/providers/LocaleProvider";
import type { MaterialProvenance } from "@/modules/content/provenance";
import { reviewBucket } from "@/modules/sanskrit/reference/dataset";

export type ContentBucket = "reference" | "ai" | "fixture" | "human";

/** Map a provenance record to the four labels shown to learners (D01.7). */
export function bucketOf(p: MaterialProvenance): ContentBucket {
  const b = reviewBucket(p);
  if (b === "human_reviewed") return "human";
  if (b === "developer_fixture") return "fixture";
  if (b === "ai_generated_unreviewed") return "ai";
  return p.origin === "public_domain" || p.origin === "licensed" ? "reference" : "ai";
}

const STYLE: Record<ContentBucket, string> = {
  human: "border-ok text-ok",
  reference: "border-parchment text-parchment",
  ai: "border-gold text-gold",
  fixture: "border-parchment text-parchment",
};

export function ProvenanceBadge({ provenance }: { provenance: MaterialProvenance }) {
  const dict = useDict();
  const href = useHref();
  const bucket = bucketOf(provenance);
  return (
    <Link
      href={href("/content")}
      data-testid="provenance-badge"
      data-bucket={bucket}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${STYLE[bucket]}`}
    >
      <span aria-hidden="true" className="inline-block size-1.5 rounded-full bg-current" />
      {bucket === "ai" ? dict.content.badgeAi : dict.content.buckets[bucket]}
    </Link>
  );
}
