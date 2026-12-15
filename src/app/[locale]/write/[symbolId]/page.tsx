import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WritingStudioRoute } from "@/components/write/WritingStudio";
import { ALL_SYMBOLS, getSymbol } from "@/modules/devanagari/alphabet";
import { getDictionary, isLocale } from "@/modules/i18n";

export function generateStaticParams() {
  return ALL_SYMBOLS.map((s) => ({ symbolId: s.id }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/write/[symbolId]">): Promise<Metadata> {
  const { locale, symbolId } = await params;
  const s = getSymbol(symbolId);
  return isLocale(locale) && s ? { title: `${getDictionary(locale).write.title}: ${s.text}` } : {};
}

export default async function WriteSymbolPage({ params }: PageProps<"/[locale]/write/[symbolId]">) {
  const { locale, symbolId } = await params;
  if (!isLocale(locale) || !getSymbol(symbolId)) notFound();
  const dict = getDictionary(locale);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.write.title}</h1>
      <p className="mt-3 text-parchment">{dict.write.lead}</p>
      <div className="mt-8">
        <WritingStudioRoute initialSymbolId={symbolId} />
      </div>
    </div>
  );
}
