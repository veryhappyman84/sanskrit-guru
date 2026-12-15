import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FlashcardDeck } from "@/components/learn/FlashcardDeck";
import { getDictionary, isLocale } from "@/modules/i18n";

export async function generateMetadata({ params }: PageProps<"/[locale]/flashcards">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getDictionary(locale).flashcards.title } : {};
}

export default async function FlashcardsPage({ params }: PageProps<"/[locale]/flashcards">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.flashcards.title}</h1>
      <p className="mt-3 text-parchment">{dict.flashcards.lead}</p>
      <div className="mt-8">
        <FlashcardDeck />
      </div>
    </div>
  );
}
