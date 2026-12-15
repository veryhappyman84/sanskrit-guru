import type { Locale } from "./config";
import en from "./dictionaries/en.json";
import ru from "./dictionaries/ru.json";

export type Dictionary = typeof en;

/**
 * The Russian dictionary must have exactly the same shape as English.
 * `satisfies` makes a missing or extra key a compile-time error.
 */
const dictionaries = { en, ru: ru satisfies Dictionary } as const;

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

/** Replace {name} placeholders. Unknown placeholders are left as they are. */
export function format(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
