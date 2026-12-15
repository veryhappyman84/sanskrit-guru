import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PracticePanel } from "@/components/learn/PracticePanel";
import { getDictionary, isLocale } from "@/modules/i18n";

export async function generateMetadata({ params }: PageProps<"/[locale]/practice">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getDictionary(locale).practice.title } : {};
}

export default async function PracticePage({ params }: PageProps<"/[locale]/practice">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.practice.title}</h1>
      <p className="mt-3 text-parchment">{dict.practice.lead}</p>
      <p className="mt-2">
        <Link href={`/${locale}/flashcards`} className="text-gold underline underline-offset-4 hover:text-ivory">
          {dict.flashcards.title}
        </Link>
      </p>
      <div className="mt-8">
        <PracticePanel />
      </div>
    </div>
  );
}
