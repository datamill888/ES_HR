import { createContext, useContext } from "react";

import type { GEmployee, GHire, GTerm, Model } from "@/lib/hr/model";
import { formatDate, type GroupKey } from "@/lib/hr/shared";

/** What a chart click opens: the records behind the number. */
export type DrillSpec = { title: string; subtitle?: string } & (
  | { kind: "employees"; rows: GEmployee[] }
  | { kind: "hires"; rows: GHire[] }
  | { kind: "exits"; rows: GTerm[] }
  | { kind: "note"; text: string }
  | { kind: "transfers"; group: GroupKey | null }
);

export const DrillContext = createContext<((d: DrillSpec) => void) | null>(
  null,
);

/** Returns an opener, or a no-op outside the provider. */
export function useDrill() {
  return useContext(DrillContext) ?? (() => {});
}

/** Shortcuts that open the detail for a filtered slice of the model. */
export function useDrillers(model: Model) {
  const drill = useDrill();
  const period = `${formatDate(model.periodStart)} – ${formatDate(model.periodEnd)}`;
  return {
    employees: (title: string, pred: (r: GEmployee) => boolean = () => true) =>
      drill({
        kind: "employees",
        title,
        subtitle: `Snapshot ${formatDate(model.endDate)}`,
        rows: model.roster.filter(pred),
      }),
    hires: (title: string, pred: (r: GHire) => boolean = () => true) =>
      drill({
        kind: "hires",
        title,
        subtitle: period,
        rows: model.hires.filter(pred),
      }),
    exits: (title: string, pred: (r: GTerm) => boolean = () => true) =>
      drill({
        kind: "exits",
        title,
        subtitle: period,
        rows: model.terms.filter(pred),
      }),
  };
}
