import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SOURCES } from "@/modules/content/sources";
import { ALL_SYMBOLS } from "@/modules/devanagari/alphabet";
import { getDictionary, isLocale } from "@/modules/i18n";
import { groupByReviewBucket } from "@/modules/sanskrit/reference/dataset";

export async function generateMetadata({ params }: PageProps<"/[locale]/content">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getDictionary(locale).content.title } : {};
}

const BUCKETS = ["reference", "ai", "fixture", "human"] as const;

/** Explains the four content labels (D01.7) with live counts from the data. */
export default async function ContentPage({ params }: PageProps<"/[locale]/content">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const ref = groupByReviewBucket();
  const counts: Record<(typeof BUCKETS)[number], number> = {
    reference: ALL_SYMBOLS.filter((s) => s.provenance.origin === "public_domain" || s.provenance.origin === "licensed").length,
    ai: ALL_SYMBOLS.filter((s) => s.provenance.origin === "ai_generated" && s.provenance.review.status !== "verified").length + ref.ai_generated_unreviewed.length,
    fixture: ref.developer_fixture.length,
    human: ref.human_reviewed.length,
  };

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.content.title}</h1>
      <p className="mt-3 text-parchment">{dict.content.lead}</p>

      <dl className="mt-8 divide-y divide-line border-y border-line" data-testid="content-buckets">
        {BUCKETS.map((b) => (
          <div key={b} className="grid gap-1 py-4 sm:grid-cols-[14rem_1fr_auto] sm:gap-4" data-bucket={b} data-count={counts[b]}>
            <dt className="font-semibold">{dict.content.buckets[b]}</dt>
            <dd className="text-parchment">{dict.content.descriptions[b]}</dd>
            <dd className="text-2xl tabular-nums text-gold sm:text-right">{counts[b]}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-6">{dict.content.current}</p>
      <p className="mt-3 text-parchment">{dict.content.pronunciation}</p>

      <h2 className="mt-10 text-sm font-semibold text-gold">{dict.content.sources}</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {SOURCES.map((s) => (
          <li key={s.id}>
            {s.authors.join(", ")}, <cite>{s.title}</cite>
            <span className="text-parchment"> — {s.license}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
