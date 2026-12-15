import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonList } from "@/components/learn/LessonList";
import { LESSON_PASS_SCORE } from "@/modules/devanagari/lessons";
import { format, getDictionary, isLocale } from "@/modules/i18n";

export async function generateMetadata({ params }: PageProps<"/[locale]/lessons">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getDictionary(locale).lessons.title } : {};
}

export default async function LessonsPage({ params }: PageProps<"/[locale]/lessons">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.lessons.title}</h1>
      <p className="mt-3 text-parchment">{format(dict.lessons.lead, { pass: LESSON_PASS_SCORE })}</p>
      <div className="mt-8">
        <LessonList />
      </div>
    </div>
  );
}
