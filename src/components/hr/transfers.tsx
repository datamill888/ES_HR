// "Transfers & reclass" detail: who makes up the bridge's net adjustment, and
// whether each person is also counted as a hire or an exit.

import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useMemo } from "react";

import { getRosterAt } from "@/lib/hr/hr.functions";
import type { GHire, GTerm, Model } from "@/lib/hr/model";
import {
  GROUP_SHORT,
  SEGMENT_SHORT,
  formatDate,
  type EmployeeRow,
  type GroupKey,
} from "@/lib/hr/shared";

import { fmtInt } from "./format";
import { DataTable, type Column } from "./tables";

export const TRANSFER_TYPES = [
  "Transfer in",
  "Transfer out",
  "Reclass in",
  "Reclass out",
  "Hired, then moved",
  "Exit while elsewhere",
  "On roster, no hire record",
  "Left roster, no exit record",
  "Hire, already on opening roster",
  "Hired, not on closing roster",
  "Exit, still on closing roster",
  "Exit, not on opening roster",
  "Other adjustment",
] as const;
type TransferType = (typeof TRANSFER_TYPES)[number];

/** Explains each type in the summary. */
const TYPE_NOTE: Record<TransferType, string> = {
  "Transfer in": "Moved in from another group; not a hire",
  "Transfer out": "Moved to another group; not an exit",
  "Reclass in": "Class or scope changed into the current filters",
  "Reclass out": "Class or scope changed out of the current filters",
  "Hired, then moved":
    "Counted as a hire here but sits in another group at the close",
  "Exit while elsewhere":
    "Counted as an exit here but was in another group at the opening",
  "On roster, no hire record":
    "New on the roster with no hire in the period (rehire, late entry)",
  "Left roster, no exit record":
    "Gone from the roster with no exit recorded in the period",
  "Hire, already on opening roster":
    "Counted as a hire but already employed at the opening — possible double count",
  "Hired, not on closing roster":
    "Counted as a hire but not on the closing roster and no exit recorded",
  "Exit, still on closing roster":
    "Counted as an exit but still on the closing roster — possible double count",
  "Exit, not on opening roster":
    "Counted as an exit but was not on the opening roster",
  "Other adjustment": "Several records offset each other",
};

const DOUBLE_COUNT = new Set<TransferType>([
  "Hire, already on opening roster",
  "Exit, still on closing roster",
]);

export interface TransferRow {
  id: string;
  name: string;
  title: string;
  type: TransferType;
  /** Net effect on the transfers bar. */
  effect: number;
  from: string;
  to: string;
  hire: string;
  exit: string;
  /** Same person with several hire or exit records in the period. */
  dupes: string;
  flagged: boolean;
}

function useRoster(date: string | null) {
  return useQuery({
    queryKey: ["hr-roster", date],
    queryFn: () => getRosterAt({ data: { date: date! } }),
    enabled: !!date,
    staleTime: 5 * 60_000,
  });
}

/**
 * Person-level reconciliation of the bridge's adjustment for one group (or
 * all shown groups): for every person, effect = on closing roster − on opening
 * roster − hires counted + exits counted. Everyone with a non-zero effect is
 * listed, so the rows sum to the roster-based net.
 */
export function reconcileTransfers(
  model: Model,
  group: GroupKey | null,
  startRoster: EmployeeRow[],
  endRoster: EmployeeRow[],
): TransferRow[] {
  const shown = new Set(model.segments);
  const inG = (r: EmployeeRow | GHire | GTerm) => {
    if (!model.inScope(r)) return false;
    const k = model.groupOf(r);
    return group ? k === group : shown.has(k);
  };
  const where = (r: EmployeeRow | undefined) => {
    if (!r) return "Not on roster";
    const k = model.groupOf(r);
    const scope = model.inScope(r)
      ? ""
      : ` (outside filters: ${r.classCode}${r.core ? "" : ", craft/union"}${
          model.groupBy === "division" ? `, ${SEGMENT_SHORT[r.segment]}` : ""
        })`;
    return `${GROUP_SHORT[k] ?? k} · ${r.classCode}${scope}`;
  };
  const start = new Map(startRoster.map((r) => [r.id, r]));
  const end = new Map(endRoster.map((r) => [r.id, r]));
  const hiresBy = new Map<string, GHire[]>();
  for (const h of model.hires) {
    const list = hiresBy.get(h.id) ?? [];
    list.push(h);
    hiresBy.set(h.id, list);
  }
  const termsBy = new Map<string, GTerm[]>();
  for (const t of model.terms) {
    const list = termsBy.get(t.id) ?? [];
    list.push(t);
    termsBy.set(t.id, list);
  }

  const ids = new Set<string>();
  for (const r of startRoster) if (inG(r)) ids.add(r.id);
  for (const r of endRoster) if (inG(r)) ids.add(r.id);
  for (const h of model.hires) if (h.id && inG(h)) ids.add(h.id);
  for (const t of model.terms) if (t.id && inG(t)) ids.add(t.id);

  const out: TransferRow[] = [];
  for (const id of ids) {
    const s = start.get(id);
    const e = end.get(id);
    const inStart = !!s && inG(s);
    const inEnd = !!e && inG(e);
    const hs = hiresBy.get(id) ?? [];
    const ts = termsBy.get(id) ?? [];
    const nH = hs.filter(inG).length;
    const nT = ts.filter(inG).length;
    const effect = Number(inEnd) - Number(inStart) - nH + nT;
    if (!effect) continue;

    let type: TransferType = "Other adjustment";
    if (effect > 0) {
      if (inEnd && !inStart && !nH && !nT) {
        if (s && model.inScope(s)) type = "Transfer in";
        else if (s) type = "Reclass in";
        else
          type = hs.length ? "Hired, then moved" : "On roster, no hire record";
      } else if (nT && inEnd) type = "Exit, still on closing roster";
      else if (nT && !inStart && !inEnd)
        type = s ? "Exit while elsewhere" : "Exit, not on opening roster";
    } else {
      if (inStart && !inEnd && !nH && !nT) {
        if (e && model.inScope(e)) type = "Transfer out";
        else if (e) type = "Reclass out";
        else
          type = ts.length
            ? "Exit while elsewhere"
            : "Left roster, no exit record";
      } else if (nH && inStart) type = "Hire, already on opening roster";
      else if (nH && !inEnd)
        type = e ? "Hired, then moved" : "Hired, not on closing roster";
    }
    const any = e ?? s ?? hs[0] ?? ts[0];
    out.push({
      id,
      name: any?.name ?? "—",
      title: any?.title ?? "",
      type,
      effect,
      from: where(s),
      to: where(e),
      hire: hs
        .map((h) => `${formatDate(h.hireDate)} · ${GROUP_SHORT[h.group]}`)
        .join("; "),
      exit: ts
        .map(
          (t) =>
            `${formatDate(t.terminationDate)} · ${GROUP_SHORT[t.group]} · ${t.reason}`,
        )
        .join("; "),
      dupes: [
        hs.length > 1 ? `${hs.length} hire records` : "",
        ts.length > 1 ? `${ts.length} exit records` : "",
      ]
        .filter(Boolean)
        .join(", "),
      flagged: DOUBLE_COUNT.has(type) || hs.length > 1 || ts.length > 1,
    });
  }
  return out;
}

const columns: Column<TransferRow>[] = [
  {
    key: "name",
    label: "Employee",
    value: (r) => r.name,
    render: (r) => (
      <div>
        <div className="font-medium">{r.name}</div>
        <div className="text-xs text-secondary-foreground">
          {r.id} {r.title ? `· ${r.title}` : ""}
        </div>
      </div>
    ),
  },
  {
    key: "type",
    label: "What happened",
    value: (r) => (r.dupes ? `${r.type} · ${r.dupes}` : r.type),
    render: (r) => (
      <span
        className={
          r.flagged
            ? "rounded-full bg-[#fdecec] px-2 py-0.5 text-xs font-medium text-[#b4232c]"
            : "rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-es-ink"
        }
      >
        {r.type}
        {r.dupes && ` · ${r.dupes}`}
      </span>
    ),
  },
  {
    key: "effect",
    label: "Effect",
    value: (r) => r.effect,
    render: (r) => (
      <b className={r.effect > 0 ? "text-[#237a35]" : "text-[#b4232c]"}>
        {r.effect > 0 ? `+${r.effect}` : r.effect}
      </b>
    ),
    align: "right",
    width: "64px",
  },
  { key: "from", label: "At opening", value: (r) => r.from },
  { key: "to", label: "At close", value: (r) => r.to },
  {
    key: "hire",
    label: "Also counted as hire",
    value: (r) => r.hire || null,
    render: (r) =>
      r.hire || <span className="text-secondary-foreground">—</span>,
  },
  {
    key: "exit",
    label: "Also counted as exit",
    value: (r) => r.exit || null,
    render: (r) =>
      r.exit || <span className="text-secondary-foreground">—</span>,
  },
];

export function TransfersDetail({
  model,
  group,
}: {
  model: Model;
  group: GroupKey | null;
}) {
  const startQ = useRoster(model.startDate);
  const endQ = useRoster(model.endDate);
  const rows = useMemo(
    () =>
      startQ.data && endQ.data
        ? reconcileTransfers(model, group, startQ.data, endQ.data)
        : null,
    [model, group, startQ.data, endQ.data],
  );
  const bar = group
    ? (model.bridge.find((b) => b.segment === group)?.other ?? 0)
    : model.bridge.reduce((a, b) => a + b.other, 0);

  if (startQ.isError || endQ.isError)
    return (
      <p className="text-sm text-[#b4232c]">
        Couldn't load the rosters:{" "}
        {((startQ.error ?? endQ.error) as Error)?.message}
      </p>
    );
  if (!rows)
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-secondary-foreground">
        <Loader2 className="size-4 animate-spin" /> Comparing the{" "}
        {formatDate(model.startDate)} and {formatDate(model.endDate)} rosters…
      </div>
    );

  const net = rows.reduce((a, r) => a + r.effect, 0);
  const byType = TRANSFER_TYPES.map((t) => {
    const rs = rows.filter((r) => r.type === t);
    return {
      type: t,
      people: rs.length,
      net: rs.reduce((a, r) => a + r.effect, 0),
    };
  }).filter((x) => x.people);
  const flagged = rows.filter((r) => r.flagged).length;
  const dupes = rows.filter((r) => r.dupes).length;
  const signed = (n: number) => (n > 0 ? `+${fmtInt(n)}` : fmtInt(n));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-border p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground">
            Chart value
          </div>
          <div className="text-2xl font-semibold text-es-ink">
            {signed(bar)}
          </div>
          <div className="text-xs text-secondary-foreground">
            Closing − opening headcount − hires + exits
          </div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground">
            People behind it
          </div>
          <div className="text-2xl font-semibold text-es-ink">
            {signed(net)}{" "}
            <span className="text-sm font-normal text-secondary-foreground">
              net from {fmtInt(rows.length)} people
            </span>
          </div>
          <div className="text-xs text-secondary-foreground">
            {net === bar
              ? "Reconciles to the chart exactly."
              : `${signed(bar - net)} from people with several assignments counted under a different ${model.groupBy === "division" ? "division" : "business unit"} in the snapshot totals.`}
          </div>
        </div>
        <div
          className={
            flagged
              ? "rounded-lg border border-[#ffccc7] bg-[#fff5f5] p-3"
              : "rounded-lg border border-border p-3"
          }
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground">
            Possible double counts
          </div>
          <div className="text-2xl font-semibold text-es-ink">
            {fmtInt(flagged)}
          </div>
          <div className="text-xs text-secondary-foreground">
            Hired while already employed, exited while still employed, or
            several hire/exit records for one person ({fmtInt(dupes)})
          </div>
        </div>
      </div>
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-xs text-secondary-foreground">
            <tr>
              <th className="px-3 py-2 font-semibold">What happened</th>
              <th className="px-3 py-2 text-right font-semibold">People</th>
              <th className="px-3 py-2 text-right font-semibold">Net</th>
              <th className="px-3 py-2 font-semibold">Meaning</th>
            </tr>
          </thead>
          <tbody>
            {byType.map((x) => (
              <tr key={x.type} className="border-t border-separator">
                <td className="px-3 py-1.5 font-medium">
                  {DOUBLE_COUNT.has(x.type) ? (
                    <span className="text-[#b4232c]">{x.type}</span>
                  ) : (
                    x.type
                  )}
                </td>
                <td className="tabular px-3 py-1.5 text-right">
                  {fmtInt(x.people)}
                </td>
                <td className="tabular px-3 py-1.5 text-right font-semibold">
                  {signed(x.net)}
                </td>
                <td className="px-3 py-1.5 text-secondary-foreground">
                  {TYPE_NOTE[x.type]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        initialSort={{ key: "type", dir: "asc" }}
        filename={`es-transfers-${group ?? "all"}-${model.endDate}`}
        pageSize={25}
        searchPlaceholder="Search name, ID, type, group…"
      />
    </div>
  );
}
