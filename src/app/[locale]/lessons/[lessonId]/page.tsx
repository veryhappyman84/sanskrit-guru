import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SymbolTile } from "@/components/alphabet/SymbolTile";
import { ProvenanceBadge } from "@/components/content/ProvenanceBadge";
import { QuizRunner } from "@/components/learn/QuizRunner";
import { ALPHABET_PROVENANCE, getSymbol } from "@/modules/devanagari/alphabet";
import { LESSONS, LESSON_PASS_SCORE, LESSON_QUIZ_QUESTIONS, getLesson } from "@/modules/devanagari/lessons";
import { format, getDictionary, isLocale } from "@/modules/i18n";

export function generateStaticParams() {
  return LESSONS.map((l) => ({ lessonId: l.id }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/lessons/[lessonId]">): Promise<Metadata> {
  const { locale, lessonId } = await params;
  const lesson = getLesson(lessonId);
  return isLocale(locale) && lesson ? { title: lesson.title[locale] } : {};
}

export default async function LessonPage({ params }: PageProps<"/[locale]/lessons/[lessonId]">) {
  const { locale, lessonId } = await params;
  const lesson = getLesson(lessonId);
  if (!isLocale(locale) || !lesson) notFound();
  const dict = getDictionary(locale);
  const n = LESSONS.findIndex((l) => l.id === lesson.id) + 1;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/${locale}/lessons`} className="text-sm text-parchment hover:text-gold">
        ← {dict.lessons.backToLessons}
      </Link>
      <p className="mt-6 text-xs text-parchment">{format(dict.lessons.lessonNumber, { n })}</p>
      <h1 className="text-3xl font-semibold tracking-tight">{lesson.title[locale]}</h1>
      <p className="mt-2 text-parchment">{lesson.summary[locale]}</p>
      <div className="mt-3">
        <ProvenanceBadge provenance={ALPHABET_PROVENANCE} />
      </div>

      <section aria-labelledby="h-study" className="mt-8">
        <h2 id="h-study" className="text-sm font-semibold text-gold">{dict.lessons.study}</h2>
        <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {lesson.symbolIds.map((id) => (
            <SymbolTile key={id} symbol={getSymbol(id)!} />
          ))}
        </div>
      </section>

      <section aria-labelledby="h-quiz" className="mt-10">
        <h2 id="h-quiz" className="text-sm font-semibold text-gold">{dict.lessons.quizTitle}</h2>
        <p className="mb-3 mt-1 text-xs text-parchment">{format(dict.quiz.notPassed, { pass: LESSON_PASS_SCORE })}</p>
        <QuizRunner symbolIds={lesson.symbolIds} lessonId={lesson.id} quizKey={`lesson:${lesson.id}`} count={LESSON_QUIZ_QUESTIONS} />
      </section>
    </div>
  );
}
