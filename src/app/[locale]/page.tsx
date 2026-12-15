import { notFound } from "next/navigation";
import { ScriptPreview } from "@/components/ScriptPreview";
import { getDictionary, isLocale } from "@/modules/i18n";

/** Curated sample words (Devanagari is canonical; IAST is derived). */
const SAMPLE_WORDS = ["नमस्ते", "संस्कृतम्", "धर्मः", "योगः"];

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-10">
      <section className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.home.heading}</h1>
        <p className="text-lg leading-relaxed text-muted">{dict.home.intro}</p>
      </section>

      <ScriptPreview
        words={SAMPLE_WORDS}
        labels={{
          title: dict.home.sampleTitle,
          caption: dict.home.sampleCaption,
          devanagari: dict.home.showDevanagari,
          iast: dict.home.showIast,
        }}
      />
    </div>
  );
}
