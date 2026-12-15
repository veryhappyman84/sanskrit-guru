import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WritingStudioRoute } from "@/components/write/WritingStudio";
import { getDictionary, isLocale } from "@/modules/i18n";

export async function generateMetadata({ params }: PageProps<"/[locale]/write">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getDictionary(locale).write.title } : {};
}

/** Writing studio, starting with the first letter (अ). */
export default async function WritePage({ params }: PageProps<"/[locale]/write">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.write.title}</h1>
      <p className="mt-3 text-parchment">{dict.write.lead}</p>
      <div className="mt-8">
        <WritingStudioRoute initialSymbolId="v-a" />
      </div>
    </div>
  );
}
