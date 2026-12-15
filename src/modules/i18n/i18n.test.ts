import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, getDictionary, isLocale, negotiateLocale } from "./index";
import en from "./dictionaries/en.json";
import ru from "./dictionaries/ru.json";

function keyPaths(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keyPaths(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("i18n", () => {
  it("supports en and ru", () => {
    expect(isLocale("en")).toBe(true);
    expect(isLocale("ru")).toBe(true);
    expect(isLocale("de")).toBe(false);
    expect(DEFAULT_LOCALE).toBe("en");
  });

  it.each([
    [null, "en"],
    ["", "en"],
    ["ru-RU,ru;q=0.9,en;q=0.8", "ru"],
    ["en-US,en;q=0.9", "en"],
    ["de-DE,de;q=0.9,ru;q=0.5", "ru"],
    ["fr", "en"],
    ["en;q=0.2,ru;q=0.8", "ru"],
    ["ru;q=0", "en"],
  ])("negotiates %j → %s", (header, expected) => {
    expect(negotiateLocale(header)).toBe(expected);
  });

  it("has identical key sets in all dictionaries", () => {
    expect(keyPaths(ru).sort()).toEqual(keyPaths(en).sort());
  });

  it("has no empty strings", () => {
    for (const dict of [getDictionary("en"), getDictionary("ru")]) {
      const values = keyPaths(dict).map((path) =>
        path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], dict),
      );
      expect(values.every((v) => typeof v === "string" && v.trim().length > 0)).toBe(true);
    }
  });
});
