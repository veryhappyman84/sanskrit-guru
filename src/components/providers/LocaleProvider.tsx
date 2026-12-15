"use client";

import { createContext, useContext, type ReactNode } from "react";
import { getDictionary, type Dictionary, type Locale } from "@/modules/i18n";

const LocaleContext = createContext<Locale>("en");

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useDict(): Dictionary {
  return getDictionary(useLocale());
}

/** Build a locale-prefixed path: href("/alphabet") → "/ru/alphabet". */
export function useHref() {
  const locale = useLocale();
  return (path: string) => `/${locale}${path === "/" ? "" : path}`;
}
