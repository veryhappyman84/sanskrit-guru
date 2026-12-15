import Link from "next/link";
import type { ReactNode } from "react";
import { BottomNav, TopNav } from "@/components/shell/Navigation";
import { LanguageSwitch } from "@/components/shell/LanguageSwitch";
import { ScriptSwitch } from "@/components/shell/ScriptSwitch";
import type { Dictionary, Locale } from "@/modules/i18n";

export function AppShell({ locale, dict, children }: { locale: Locale; dict: Dictionary; children: ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-gold focus:px-3 focus:py-2 focus:text-night">
        {dict.nav.skip}
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-night/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href={`/${locale}`} className="mr-auto flex items-baseline gap-2" aria-label={`${dict.meta.title}, ${dict.nav.home}`}>
            <span lang="sa-Deva" className="font-deva text-2xl leading-none text-gold" aria-hidden="true">
              गुरु
            </span>
            <span className="text-base font-semibold tracking-tight text-ivory">{dict.meta.title}</span>
          </Link>
          <TopNav />
          <ScriptSwitch compact />
          <LanguageSwitch />
        </div>
      </header>

      <p role="note" className="border-b border-line bg-charcoal px-4 py-2 text-center text-xs text-parchment" data-testid="preview-banner">
        {dict.preview.banner}{" "}
        <Link href={`/${locale}/content`} className="text-gold underline underline-offset-2">
          {dict.preview.link}
        </Link>
      </p>

      <main id="main" className="flex-1 px-4 pb-28 pt-8 md:pb-16">
        {children}
      </main>

      <footer className="border-t border-line px-4 pb-24 pt-6 text-center text-xs text-parchment md:pb-6">
        <p>{dict.footer.aiNotice}</p>
        <p className="mt-1">{dict.footer.fonts}</p>
      </footer>
      <BottomNav />
    </>
  );
}
