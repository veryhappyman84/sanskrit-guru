"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDict, useHref } from "@/components/providers/LocaleProvider";

type Item = { path: string; key: "alphabet" | "lessons" | "practice" | "flashcards" | "write" | "progress"; glyph: string };

const ITEMS: Item[] = [
  { path: "/alphabet", key: "alphabet", glyph: "अ" },
  { path: "/lessons", key: "lessons", glyph: "पाठ" },
  { path: "/practice", key: "practice", glyph: "?" },
  { path: "/flashcards", key: "flashcards", glyph: "◫" },
  { path: "/write", key: "write", glyph: "✎" },
  { path: "/progress", key: "progress", glyph: "◔" },
];

/** Five items fit a phone's bottom bar; flashcards are reachable from Practice and the top bar. */
const MOBILE_KEYS: Item["key"][] = ["alphabet", "lessons", "practice", "write", "progress"];

function useActive() {
  const pathname = usePathname() ?? "";
  const href = useHref();
  return (path: string) => pathname === href(path) || pathname.startsWith(href(path) + "/");
}

export function TopNav() {
  const dict = useDict();
  const href = useHref();
  const isActive = useActive();
  return (
    <nav aria-label={dict.nav.main} className="hidden md:block">
      <ul className="flex items-center gap-1">
        {ITEMS.map((item) => (
          <li key={item.key}>
            <Link
              href={href(item.path)}
              aria-current={isActive(item.path) ? "page" : undefined}
              className={`rounded-md px-3 py-2 text-sm transition-colors ${
                isActive(item.path) ? "text-gold" : "text-parchment hover:text-ivory"
              }`}
            >
              {dict.nav[item.key]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function BottomNav() {
  const dict = useDict();
  const href = useHref();
  const isActive = useActive();
  return (
    <nav
      aria-label={dict.nav.main}
      data-testid="bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-night/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {ITEMS.filter((i) => MOBILE_KEYS.includes(i.key)).map((item) => {
          const active = isActive(item.path);
          return (
            <li key={item.key}>
              <Link
                href={href(item.path)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${
                  active ? "text-gold" : "text-parchment"
                }`}
              >
                <span aria-hidden="true" lang="sa-Deva" className="font-deva text-lg leading-none">
                  {item.glyph}
                </span>
                {dict.nav[item.key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
