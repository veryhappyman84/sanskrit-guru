import Link from "next/link";
import type { ReactNode } from "react";
import { LOCALES, type Dictionary, type Locale } from "@/modules/i18n";

interface AppShellProps {
  locale: Locale;
  dict: Dictionary;
  children: ReactNode;
}

const LOCALE_LABELS: Record<Locale, string> = { en: "English", ru: "Русский" };

export function AppShell({ locale, dict, children }: AppShellProps) {
  const upcoming = [dict.nav.learn, dict.nav.library, dict.nav.progress];

  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <Link href={`/${locale}`} className="flex items-center gap-2 text-lg font-semibold">
            <span lang="sa" className="font-deva text-2xl" aria-hidden="true">
              ॐ
            </span>
            <span>{dict.meta.title}</span>
          </Link>

          <nav aria-label="Main" className="flex items-center gap-4 text-sm">
            <Link href={`/${locale}`} aria-current="page" className="font-medium">
              {dict.nav.home}
            </Link>
            {upcoming.map((label) => (
              <span
                key={label}
                aria-disabled="true"
                title={dict.home.comingSoon}
                className="cursor-not-allowed text-muted"
              >
                {label}
              </span>
            ))}
          </nav>

          <nav aria-label={dict.nav.language} className="flex gap-2 text-sm">
            {LOCALES.map((l) => (
              <Link
                key={l}
                href={`/${l}`}
                hrefLang={l}
                lang={l}
                aria-current={l === locale ? "true" : undefined}
                className={
                  l === locale
                    ? "rounded bg-accent px-2 py-1 text-white"
                    : "rounded px-2 py-1 hover:bg-line"
                }
              >
                {LOCALE_LABELS[l]}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <div role="status" className="bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
        {dict.status.foundation}
      </div>

      <main className="flex-1 px-4 py-10">{children}</main>

      <footer className="border-t border-line px-4 py-6 text-center text-xs text-muted">
        {dict.footer.aiNotice}
      </footer>
    </>
  );
}
