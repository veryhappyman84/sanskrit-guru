import { GROUP_LABEL, consonantsInGroup } from "@/modules/devanagari/alphabet";
import type { ConsonantGroup, Manner } from "@/modules/devanagari/types";
import type { Dictionary, Locale } from "@/modules/i18n";
import { SymbolTile } from "./SymbolTile";

const ROWS: ConsonantGroup[] = ["velar", "palatal", "retroflex", "dental", "labial"];
const COLS: Manner[] = ["voiceless_unaspirated", "voiceless_aspirated", "voiced_unaspirated", "voiced_aspirated", "nasal"];

/**
 * The traditional 5×5 table of stops and nasals: rows by place of articulation,
 * columns by manner. A real data table, so screen readers announce row and column.
 */
export function VargaGrid({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-[22rem] table-fixed border-separate border-spacing-1.5" data-testid="varga-grid">
        <caption className="mb-3 text-left text-sm text-parchment">{dict.alphabet.vargaCaption}</caption>
        <colgroup>
          <col className="w-16 sm:w-32" />
          {COLS.map((m) => (
            <col key={m} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <td />
            {COLS.map((m) => (
              <th key={m} scope="col" className="px-1 pb-1 text-center text-[11px] font-normal leading-tight text-parchment">
                {dict.alphabet.manners[m as keyof typeof dict.alphabet.manners]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((g) => (
            <tr key={g}>
              <th scope="row" className="pr-1 text-left align-middle text-[11px] font-normal leading-tight text-gold sm:w-28 sm:text-xs">
                {GROUP_LABEL[g][locale]}
              </th>
              {consonantsInGroup(g).map((c) => (
                <td key={c.id} className="p-0">
                  <SymbolTile symbol={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
