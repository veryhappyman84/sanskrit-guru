/**
 * Registry of methodological and lexical references (owner decision, Stage 00.1).
 *
 * Bibliographic fields marked `bibliographyConfirmed: false` were entered from
 * general knowledge and MUST be confirmed against a physical or scanned copy
 * before they are cited in learner-facing material (docs/OPEN_ISSUES.md).
 *
 * Copyrighted works are "reference-only": the project may follow their general
 * teaching approach but never reproduces their text, examples or exercises.
 */
import { z } from "@/modules/config/zod";
import { LICENSE_IDS } from "./provenance";

export const sourceSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(["textbook", "grammar", "dictionary", "text_edition", "translation"]),
  authors: z.array(z.string().min(1)).min(1),
  title: z.string().min(1),
  edition: z.string().nullable(),
  publisher: z.string().nullable(),
  year: z.number().int().nullable(),
  license: z.enum(LICENSE_IDS),
  /** Why this license applies (e.g. public-domain reasoning). */
  licenseNote: z.string().min(1),
  bibliographyConfirmed: z.boolean(),
  role: z.enum(["methodology", "grammar_reference", "lexical_reference"]),
});
export type Source = z.infer<typeof sourceSchema>;

export const SOURCES: readonly Source[] = [
  {
    id: "kochergina-uchebnik",
    kind: "textbook",
    authors: ["В. А. Кочергина (V. A. Kochergina)"],
    title: "Учебник санскрита (Sanskrit textbook)",
    edition: null,
    publisher: null,
    year: null,
    license: "reference-only",
    licenseNote: "In copyright. Used only as a methodological reference; no reproduction.",
    bibliographyConfirmed: false,
    role: "methodology",
  },
  {
    id: "egenes-introduction",
    kind: "textbook",
    authors: ["Thomas Egenes"],
    title: "Introduction to Sanskrit",
    edition: null,
    publisher: null,
    year: null,
    license: "reference-only",
    licenseNote: "In copyright. Used only as a methodological reference; no reproduction.",
    bibliographyConfirmed: false,
    role: "methodology",
  },
  {
    id: "coulson-sanskrit",
    kind: "textbook",
    authors: ["Michael Coulson"],
    title: "Sanskrit: An Introduction to the Classical Language",
    edition: null,
    publisher: null,
    year: null,
    license: "reference-only",
    licenseNote: "In copyright. Used only as a methodological reference; no reproduction.",
    bibliographyConfirmed: false,
    role: "methodology",
  },
  {
    id: "macdonell-grammar-students",
    kind: "grammar",
    authors: ["Arthur Anthony Macdonell"],
    title: "A Sanskrit Grammar for Students",
    edition: null,
    publisher: null,
    year: null,
    license: "public-domain",
    licenseNote:
      "Author died 1930. Public-domain status of the specific edition used must be confirmed per jurisdiction before quoting.",
    bibliographyConfirmed: false,
    role: "grammar_reference",
  },
  {
    id: "whitney-sanskrit-grammar",
    kind: "grammar",
    authors: ["William Dwight Whitney"],
    title: "Sanskrit Grammar",
    edition: null,
    publisher: null,
    year: null,
    license: "public-domain",
    licenseNote: "Author died 1894; 19th-century editions are in the public domain. Confirm the edition used.",
    bibliographyConfirmed: false,
    role: "grammar_reference",
  },
  {
    id: "monier-williams-dictionary",
    kind: "dictionary",
    authors: ["Monier Monier-Williams"],
    title: "A Sanskrit-English Dictionary",
    edition: null,
    publisher: null,
    year: null,
    license: "public-domain",
    licenseNote:
      "Author died 1899; the dictionary text is in the public domain. Digitized editions may carry their own terms — check before reuse.",
    bibliographyConfirmed: false,
    role: "lexical_reference",
  },
];

export function getSource(id: string): Source | undefined {
  return SOURCES.find((s) => s.id === id);
}
