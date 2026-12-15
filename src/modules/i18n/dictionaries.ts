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
