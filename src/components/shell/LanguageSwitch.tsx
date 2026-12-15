"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDict, useLocale } from "@/components/providers/LocaleProvider";
import { LOCALES, type Locale } from "@/modules/i18n";

const LABEL: Record<Locale, string> = { en: "EN", ru: "RU" };
const FULL: Record<Locale, string> = { en: "English", ru: "Русский" };

/** Switches language and keeps the current page. */
export function LanguageSwitch() {
  const dict = useDict();
  const locale = useLocale();
  const pathname = usePathname() ?? `/${locale}`;
  const rest = pathname.replace(/^\/(en|ru)(?=\/|$)/, "");
  return (
    <nav aria-label={dict.nav.language} className="flex gap-1 text-sm">
      {LOCALES.map((l) => (
        <Link
          key={l}
          href={`/${l}${rest}`}
          hrefLang={l}
          lang={l}
          aria-current={l === locale ? "true" : undefined}
          className={`rounded px-2 py-1 ${l === locale ? "text-gold" : "text-parchment hover:text-ivory"}`}
        >
          <span aria-hidden="true">{LABEL[l]}</span>
          <span className="sr-only">{FULL[l]}</span>
        </Link>
      ))}
    </nav>
  );
}
