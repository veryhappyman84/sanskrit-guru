import { CONJUNCTS, DIGITS, SPECIAL_SIGNS, VOWEL_SIGNS, consonantsInGroup } from "./alphabet";
import type { Localized } from "./types";

export interface Lesson {
  id: string;
  title: Localized;
  summary: Localized;
  symbolIds: string[];
}

/** Score (0–100) required to complete a lesson. */
export const LESSON_PASS_SCORE = 80;

/** Every lesson quiz has exactly this many questions (progress integrity checks rely on it). */
export const LESSON_QUIZ_QUESTIONS = 10;

const ids = (xs: ReadonlyArray<{ id: string }>) => xs.map((x) => x.id);
const L = (en: string, ru: string): Localized => ({ en, ru });

/** Sequence: vowels → consonants by varga → vowel signs → special signs → digits → conjuncts. */
export const LESSONS: readonly Lesson[] = [
  {
    id: "l01-simple-vowels",
    title: L("Simple vowels", "Простые гласные"),
    summary: L("a, i, u — short and long.", "a, i, u — краткие и долгие."),
    symbolIds: ["v-a", "v-aa", "v-i", "v-ii", "v-u", "v-uu"],
  },
  {
    id: "l02-more-vowels",
    title: L("Vocalic r and l, e, ai, o, au", "Слоговые r и l, e, ai, o, au"),
    summary: L("The remaining eight vowels, including the rare ones.", "Остальные восемь гласных, включая редкие."),
    symbolIds: ["v-r", "v-rr", "v-l", "v-ll", "v-e", "v-ai", "v-o", "v-au"],
  },
  { id: "l03-velars", title: L("Velars", "Заднеязычные"), summary: L("ka kha ga gha ṅa", "ka kha ga gha ṅa"), symbolIds: ids(consonantsInGroup("velar")) },
  { id: "l04-palatals", title: L("Palatals", "Палатальные"), summary: L("ca cha ja jha ña", "ca cha ja jha ña"), symbolIds: ids(consonantsInGroup("palatal")) },
  { id: "l05-retroflexes", title: L("Retroflexes", "Ретрофлексные"), summary: L("ṭa ṭha ḍa ḍha ṇa", "ṭa ṭha ḍa ḍha ṇa"), symbolIds: ids(consonantsInGroup("retroflex")) },
  { id: "l06-dentals", title: L("Dentals", "Зубные"), summary: L("ta tha da dha na", "ta tha da dha na"), symbolIds: ids(consonantsInGroup("dental")) },
  { id: "l07-labials", title: L("Labials", "Губные"), summary: L("pa pha ba bha ma", "pa pha ba bha ma"), symbolIds: ids(consonantsInGroup("labial")) },
  { id: "l08-semivowels", title: L("Semivowels", "Полугласные"), summary: L("ya ra la va", "ya ra la va"), symbolIds: ids(consonantsInGroup("semivowel")) },
  { id: "l09-sibilants", title: L("Sibilants and h", "Сибилянты и h"), summary: L("śa ṣa sa ha", "śa ṣa sa ha"), symbolIds: ids(consonantsInGroup("sibilant")) },
  {
    id: "l10-vowel-signs",
    title: L("Vowel signs", "Знаки гласных"),
    summary: L("How vowels attach to consonants.", "Как гласные присоединяются к согласным."),
    symbolIds: ids(VOWEL_SIGNS),
  },
  {
    id: "l11-special-signs",
    title: L("Special signs", "Особые знаки"),
    summary: L("anusvāra, visarga, candrabindu, virāma, avagraha, oṃ", "anusvāra, visarga, candrabindu, virāma, avagraha, oṃ"),
    symbolIds: ids(SPECIAL_SIGNS),
  },
  { id: "l12-digits", title: L("Digits", "Цифры"), summary: L("० to ९", "от ० до ९"), symbolIds: ids(DIGITS) },
  {
    id: "l13-first-conjuncts",
    title: L("First conjuncts", "Первые лигатуры"),
    summary: L("Common consonant clusters.", "Частые сочетания согласных."),
    symbolIds: ids(CONJUNCTS),
  },
];

export function getLesson(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}
