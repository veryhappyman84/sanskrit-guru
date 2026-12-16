import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LearnedToggle } from "@/components/alphabet/LearnedToggle";
import { ProvenanceBadge } from "@/components/content/ProvenanceBadge";
import { SanskritText } from "@/components/sanskrit/SanskritText";
import { Yantra } from "@/components/shell/Yantra";
import {
  ALL_SYMBOLS,
  CATEGORY_LABEL,
  GROUP_LABEL,
  MANNER_LABEL,
  PLACE_LABEL,
  getSymbol,
  syllablesFor,
} from "@/modules/devanagari/alphabet";
import type { DevanagariSymbol, Localized } from "@/modules/devanagari/types";
import { getDictionary, isLocale, type Locale } from "@/modules/i18n";
import { REFERENCE_ENTRIES } from "@/modules/sanskrit/reference/dataset";

export function generateStaticParams() {
  return ALL_SYMBOLS.map((s) => ({ symbolId: s.id }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/alphabet/[symbolId]">): Promise<Metadata> {
  const { locale, symbolId } = await params;
  const s = getSymbol(symbolId);
  if (!isLocale(locale) || !s) return {};
  return { title: `${s.text} ${s.iast}` };
}

function facts(s: DevanagariSymbol, locale: Locale, dict: ReturnType<typeof getDictionary>): Array<[string, string]> {
  const t = (l: Localized) => l[locale];
  const rows: Array<[string, string]> = [
    [dict.symbol.category, t(CATEGORY_LABEL[s.category])],
    [dict.symbol.unicode, s.codepoints.join(" ")],
  ];
  if (s.category === "consonant") {
    rows.push([dict.symbol.group, t(GROUP_LABEL[s.group])], [dict.symbol.place, t(PLACE_LABEL[s.place])], [dict.symbol.manner, t(MANNER_LABEL[s.manner])]);
  }
  if (s.category === "vowel") rows.push([dict.symbol.place, t(PLACE_LABEL[s.place])]);
  return rows;
}

export default async function SymbolPage({ params }: PageProps<"/[locale]/alphabet/[symbolId]">) {
  const { locale, symbolId } = await params;
  const s = getSymbol(symbolId);
  if (!isLocale(locale) || !s) notFound();
  const dict = getDictionary(locale);
  const index = ALL_SYMBOLS.findIndex((x) => x.id === s.id);
  const prev = ALL_SYMBOLS[index - 1];
  const next = ALL_SYMBOLS[index + 1];
  const words =
    s.category === "consonant" || s.category === "vowel" || s.category === "conjunct"
      ? REFERENCE_ENTRIES.filter((e) => e.kind === "word" && e.devanagari.includes(s.text)).slice(0, 6)
      : [];
  const related = s.category === "vowel" && s.matraId ? getSymbol(s.matraId) : s.category === "vowel_sign" ? getSymbol(s.vowelId) : undefined;

  return (
    <article className="mx-auto max-w-5xl" data-testid="symbol-page" data-symbol-id={s.id}>
      <Link href={`/${locale}/alphabet`} className="text-sm text-parchment hover:text-gold">
        ← {dict.symbol.back}
      </Link>

      <div className="mt-6 grid gap-10 md:grid-cols-[minmax(0,22rem)_1fr] md:items-start">
        <div className="relative mx-auto aspect-square w-full max-w-[22rem]">
          <Yantra animate className="absolute inset-0 size-full text-gold/40" />
          <div className="absolute inset-0 flex items-center justify-center">
            <h1 className="text-center">
              <SanskritText deva={s.display} iast={s.iast} both className="text-8xl leading-none text-ivory sm:text-9xl" />
            </h1>
          </div>
        </div>

        <div className="space-y-8">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-2xl">
              <span lang="sa-Latn" className="font-iast text-gold">{s.iast || "—"}</span>
              {s.name[locale] !== s.iast && <span className="ml-3 text-base text-parchment">{s.name[locale]}</span>}
            </p>
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {facts(s, locale, dict).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-parchment">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            {related && (
              <div className="contents">
                <dt className="text-parchment">{s.category === "vowel" ? dict.symbol.vowelSignOf : dict.symbol.vowelOf}</dt>
                <dd>
                  <Link href={`/${locale}/alphabet/${related.id}`} className="text-gold underline underline-offset-2">
                    <span lang="sa-Deva" className="font-deva text-lg">{related.display}</span> {related.iast}
                  </Link>
                </dd>
              </div>
            )}
          </dl>

          <section aria-labelledby="h-about">
            <h2 id="h-about" className="text-sm font-semibold text-gold">{dict.symbol.about}</h2>
            <p className="mt-2 max-w-prose">{s.explanation[locale]}</p>
          </section>

          <section aria-labelledby="h-pron">
            <h2 id="h-pron" className="text-sm font-semibold text-gold">{dict.symbol.pronunciation}</h2>
            <p className="mt-2 max-w-prose text-parchment">{s.pronunciation[locale]}</p>
          </section>

          {s.id === "s-om" && (
            <section aria-labelledby="h-om" className="rounded-md border border-line p-4" data-testid="om-note">
              <h2 id="h-om" className="text-sm font-semibold text-gold">{dict.symbol.omNote.title}</h2>
              <dl className="mt-2 max-w-prose space-y-2">
                <div>
                  <dt className="inline font-deva text-xl" lang="sa-Deva">ॐ</dt> <dd className="inline">— {dict.symbol.omNote.sign}</dd>
                </div>
                <div>
                  <dt className="inline font-deva text-xl" lang="sa-Deva">ओं</dt> <dd className="inline">— {dict.symbol.omNote.letters}</dd>
                </div>
                <div>
                  <dt className="inline font-iast" lang="sa-Latn">oṃ</dt> <dd className="inline">— {dict.symbol.omNote.iast}</dd>
                </div>
              </dl>
              <p className="mt-2 max-w-prose text-parchment">{dict.symbol.omNote.quiz}</p>
              <p className="mt-2 text-xs text-err" data-testid="om-note-unreviewed">{dict.symbol.omNote.unreviewed}</p>
            </section>
          )}

          {s.category === "conjunct" && (
            <section aria-labelledby="h-comp">
              <h2 id="h-comp" className="text-sm font-semibold text-gold">{dict.symbol.components}</h2>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-2xl">
                {s.components.map((id, i) => {
                  const c = getSymbol(id)!;
                  return (
                    <span key={id} className="flex items-center gap-2">
                      {i > 0 && <span className="text-parchment">+</span>}
                      <Link href={`/${locale}/alphabet/${c.id}`} className="hover:text-gold">
                        <SanskritText deva={c.text} iast={c.iast} />
                      </Link>
                    </span>
                  );
                })}
              </p>
            </section>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <LearnedToggle symbolId={s.id} />
            <Link href={`/${locale}/write/${s.id}`} className="rounded-full border border-line px-4 py-2 text-sm hover:border-gold">
              {dict.symbol.write}
            </Link>
            <ProvenanceBadge provenance={s.provenance} />
          </div>
        </div>
      </div>

      {s.category === "consonant" && (
        <section aria-labelledby="h-syl" className="mt-12">
          <h2 id="h-syl" className="text-sm font-semibold text-gold">{dict.symbol.syllables}</h2>
          <ul className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {syllablesFor(s).map((x) => (
              <li key={x.text} className="rounded-md border border-line bg-panel/60 py-2 text-center">
                <SanskritText deva={x.text} iast={x.iast} both className="text-2xl" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {words.length > 0 && (
        <section aria-labelledby="h-words" className="mt-12">
          <h2 id="h-words" className="text-sm font-semibold text-gold">{dict.symbol.words}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {words.map((w) => (
              <li key={w.id} className="rounded-md border border-line px-3 py-1.5">
                <SanskritText deva={w.devanagari} iast={w.iast} className="text-lg" />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-parchment">{dict.symbol.wordsNote}</p>
        </section>
      )}

      <nav className="mt-14 flex justify-between border-t border-line pt-6 text-sm" aria-label={`${dict.symbol.previous} / ${dict.symbol.next}`}>
        {prev ? (
          <Link href={`/${locale}/alphabet/${prev.id}`} rel="prev" className="text-parchment hover:text-gold">
            ← {dict.symbol.previous}: <span lang="sa-Deva" className="font-deva">{prev.display}</span>
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link href={`/${locale}/alphabet/${next.id}`} rel="next" className="text-parchment hover:text-gold">
            {dict.symbol.next}: <span lang="sa-Deva" className="font-deva">{next.display}</span> →
          </Link>
        )}
      </nav>
    </article>
  );
}
