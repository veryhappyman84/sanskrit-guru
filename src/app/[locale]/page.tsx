import Link from "next/link";
import { notFound } from "next/navigation";
import { HomeProgress } from "@/components/learn/HomeProgress";
import { LessonList } from "@/components/learn/LessonList";
import { Yantra } from "@/components/shell/Yantra";
import { getDictionary, isLocale } from "@/modules/i18n";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  return (
    <div className="mx-auto max-w-5xl">
      <section className="grid items-center gap-10 md:grid-cols-[1fr_minmax(0,24rem)]">
        <div>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{dict.home.title}</h1>
          <p className="mt-5 max-w-xl text-lg text-parchment">{dict.home.lead}</p>
          <HomeProgress />
          <p className="mt-4">
            <Link href={`/${locale}/alphabet`} className="text-gold underline underline-offset-4 hover:text-ivory">
              {dict.home.explore}
            </Link>
          </p>
        </div>
        <figure className="relative mx-auto aspect-square w-64 sm:w-80 md:w-full">
          <Yantra animate className="absolute inset-0 size-full text-gold/45" />
          <span lang="sa-Deva" aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-deva text-[9rem] leading-none text-ivory sm:text-[11rem]">
            अ
          </span>
          <figcaption className="absolute -bottom-8 inset-x-0 text-center text-xs text-parchment">{dict.home.glyphCaption}</figcaption>
        </figure>
      </section>

      <section aria-labelledby="h-path" className="mt-20 max-w-3xl">
        <h2 id="h-path" className="mb-6 text-xl font-semibold text-gold">{dict.home.pathTitle}</h2>
        <LessonList />
      </section>
    </div>
  );
}
