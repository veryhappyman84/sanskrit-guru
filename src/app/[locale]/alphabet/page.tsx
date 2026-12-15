import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SymbolTile } from "@/components/alphabet/SymbolTile";
import { VargaGrid } from "@/components/alphabet/VargaGrid";
import { CONJUNCTS, DIGITS, GROUP_LABEL, SPECIAL_SIGNS, VOWELS, VOWEL_SIGNS, consonantsInGroup } from "@/modules/devanagari/alphabet";
import { getDictionary, isLocale } from "@/modules/i18n";

export async function generateMetadata({ params }: PageProps<"/[locale]/alphabet">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getDictionary(locale).alphabet.title } : {};
}

const SECTIONS = ["vowels", "consonants", "vowelSigns", "special", "digits", "conjuncts"] as const;

export default async function AlphabetPage({ params }: PageProps<"/[locale]/alphabet">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const s = dict.alphabet.sections;

  return (
    <div className="mx-auto max-w-5xl">
      <header className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{dict.alphabet.title}</h1>
        <p className="mt-3 text-parchment">{dict.alphabet.lead}</p>
      </header>

      <nav aria-label={dict.alphabet.sectionNav} className="sticky top-[57px] z-20 -mx-4 mt-6 overflow-x-auto border-b border-line bg-night/90 px-4 py-2 backdrop-blur">
        <ul className="flex gap-4 whitespace-nowrap text-sm">
          {SECTIONS.map((id) => (
            <li key={id}>
              <a href={`#${id}`} className="text-parchment hover:text-gold">
                {s[id]}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section id="vowels" aria-labelledby="h-vowels" className="scroll-mt-32 pt-10">
        <h2 id="h-vowels" className="text-xl font-semibold text-gold">{s.vowels}</h2>
        <div className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
          {VOWELS.map((v) => (
            <SymbolTile key={v.id} symbol={v} rare={v.frequency === "rare"} />
          ))}
        </div>
      </section>

      <section id="consonants" aria-labelledby="h-consonants" className="scroll-mt-32 pt-12">
        <h2 id="h-consonants" className="mb-4 text-xl font-semibold text-gold">{s.consonants}</h2>
        <VargaGrid dict={dict} locale={locale} />
        <h3 className="mt-8 text-base font-semibold">{dict.alphabet.otherConsonants}</h3>
        {(["semivowel", "sibilant"] as const).map((g) => (
          <div key={g} className="mt-3">
            <p className="text-xs text-gold">{GROUP_LABEL[g][locale]}</p>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
              {consonantsInGroup(g).map((c) => (
                <SymbolTile key={c.id} symbol={c} />
              ))}
            </div>
          </div>
        ))}
      </section>

      <section id="vowelSigns" aria-labelledby="h-vowelSigns" className="scroll-mt-32 pt-12">
        <h2 id="h-vowelSigns" className="text-xl font-semibold text-gold">{s.vowelSigns}</h2>
        <p className="mt-2 max-w-2xl text-sm text-parchment">{dict.alphabet.vowelSignsLead}</p>
        <div className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
          {VOWEL_SIGNS.map((m) => (
            <SymbolTile key={m.id} symbol={m} />
          ))}
        </div>
      </section>

      <section id="special" aria-labelledby="h-special" className="scroll-mt-32 pt-12">
        <h2 id="h-special" className="text-xl font-semibold text-gold">{s.special}</h2>
        <div className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {SPECIAL_SIGNS.map((x) => (
            <SymbolTile key={x.id} symbol={x} />
          ))}
        </div>
      </section>

      <section id="digits" aria-labelledby="h-digits" className="scroll-mt-32 pt-12">
        <h2 id="h-digits" className="text-xl font-semibold text-gold">{s.digits}</h2>
        <div className="mt-4 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
          {DIGITS.map((d) => (
            <SymbolTile key={d.id} symbol={d} />
          ))}
        </div>
      </section>

      <section id="conjuncts" aria-labelledby="h-conjuncts" className="scroll-mt-32 pt-12">
        <h2 id="h-conjuncts" className="text-xl font-semibold text-gold">{s.conjuncts}</h2>
        <div className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {CONJUNCTS.map((j) => (
            <SymbolTile key={j.id} symbol={j} />
          ))}
        </div>
      </section>
    </div>
  );
}
