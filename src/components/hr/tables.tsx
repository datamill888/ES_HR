import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
} from "lucide-react";

import type { Model } from "@/lib/hr/model";
import {
  GROUP_BY_LABEL,
  GROUP_LABEL,
  GROUP_SHORT,
  VOL_TURNOVER_THRESHOLD,
} from "@/lib/hr/shared";

import { useDrillers } from "./drill-context";
import { downloadCsv, fmtDelta, fmtInt, fmtPct, toCsv } from "./format";
import { SegmentDot, cx } from "./ui";

export interface Column<T> {
  key: string;
  label: string;
  value: (row: T) => string | number | null;
  render?: (row: T) => ReactNode;
  align?: "left" | "right";
  width?: string;
}

export function DataTable<T>({
  rows,
  columns,
  initialSort,
  filename,
  pageSize = 15,
  searchPlaceholder = "Search…",
  toolbar,
}: {
  rows: T[];
  columns: Column<T>[];
  initialSort?: { key: string; dir: "asc" | "desc" };
  filename: string;
  pageSize?: number;
  searchPlaceholder?: string;
  toolbar?: ReactNode;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(
    initialSort ?? { key: columns[0].key, dir: "asc" as const },
  );
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const col = columns.find((c) => c.key === sort.key) ?? columns[0];
    const out = needle
      ? rows.filter((r) =>
          columns.some((c) =>
            String(c.value(r) ?? "")
              .toLowerCase()
              .includes(needle),
          ),
        )
      : [...rows];
    out.sort((a, b) => {
      const av = col.value(a);
      const bv = col.value(b);
      if (av == null || av === "") return 1;
      if (bv == null || bv === "") return -1;
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv));
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return out;
  }, [rows, columns, q, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const slice = filtered.slice((current - 1) * pageSize, current * pageSize);

  const exportCsv = () => {
    const data = filtered.map((r) =>
      Object.fromEntries(columns.map((c) => [c.key, c.value(r)])),
    );
    downloadCsv(`${filename}.csv`, toCsv(data, columns));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="no-print flex flex-wrap items-center gap-2">
        <label className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-secondary-foreground" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            className="h-9 w-full rounded-lg border border-border bg-white pl-8 pr-3 text-sm outline-none focus:border-es-blue focus:ring-2 focus:ring-es-blue/20"
          />
        </label>
        {toolbar}
        <span className="tabular ml-auto text-xs text-secondary-foreground">
          {fmtInt(filtered.length)}{" "}
          {filtered.length === 1 ? "record" : "records"}
        </span>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-sm font-medium text-es-ink hover:bg-secondary"
        >
          <Download className="size-4" /> Export CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[760px] border-collapse text-[13px]">
          <thead className="bg-[#f6f8fa] text-left text-[11px] uppercase tracking-wider text-secondary-foreground">
            <tr>
              {columns.map((c) => {
                const active = sort.key === c.key;
                return (
                  <th
                    key={c.key}
                    style={{ width: c.width }}
                    className={cx(
                      "px-3 py-2.5 font-semibold",
                      c.align === "right" && "text-right",
                    )}
                  >
                    <button
                      type="button"
                      className={cx(
                        "inline-flex items-center gap-1 hover:text-es-ink",
                        active && "text-es-ink",
                      )}
                      onClick={() => {
                        setSort(
                          active
                            ? {
                                key: c.key,
                                dir: sort.dir === "asc" ? "desc" : "asc",
                              }
                            : { key: c.key, dir: "asc" },
                        );
                        setPage(1);
                      }}
                    >
                      {c.label}
                      {active &&
                        (sort.dir === "asc" ? (
                          <ArrowUp className="size-3" />
                        ) : (
                          <ArrowDown className="size-3" />
                        ))}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {slice.map((r, i) => (
              <tr
                key={i}
                className="border-t border-separator hover:bg-[#f7fafc]"
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cx(
                      "px-3 py-2 align-middle",
                      c.align === "right" && "tabular text-right",
                    )}
                  >
                    {c.render ? c.render(r) : (c.value(r) ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
            {!slice.length && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-10 text-center text-secondary-foreground"
                >
                  No matching records.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="no-print flex items-center justify-end gap-2 text-xs text-secondary-foreground">
          <span className="tabular">
            Page {current} of {pages}
          </span>
          <button
            type="button"
            disabled={current <= 1}
            onClick={() => setPage(current - 1)}
            className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-white disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            disabled={current >= pages}
            onClick={() => setPage(current + 1)}
            className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-white disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Segment scorecard: the board's per-division table, computed live. */
export function SegmentScorecard({ model }: { model: Model }) {
  const dr = useDrillers(model);
  const rows = model.hcBySegment;
  const link =
    "cursor-pointer underline decoration-dotted decoration-1 underline-offset-4 hover:text-es-blue";
  const tot = rows.reduce(
    (a, r) => ({
      hc: a.hc + r.hc,
      start: a.start + r.start,
      hires: a.hires + r.hires,
      terms: a.terms + r.terms,
      vol: a.vol + r.vol,
    }),
    { hc: 0, start: 0, hires: 0, terms: 0, vol: 0 },
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-secondary-foreground">
            <th className="py-2 pr-2 font-semibold">
              {GROUP_BY_LABEL[model.groupBy]}
            </th>
            <th className="py-2 px-2 text-right font-semibold">Opening</th>
            <th className="py-2 px-2 text-right font-semibold">Hires</th>
            <th className="py-2 px-2 text-right font-semibold">Exits</th>
            <th className="py-2 px-2 text-right font-semibold">Current</th>
            <th className="py-2 px-2 text-right font-semibold">Change</th>
            <th className="py-2 pl-2 text-right font-semibold">
              Vol. turnover
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const change = r.hc - r.start;
            const hot =
              r.volRate != null && r.volRate >= VOL_TURNOVER_THRESHOLD;
            return (
              <tr key={r.segment} className="border-b border-separator">
                <td
                  className="py-2.5 pr-2 font-medium"
                  title={GROUP_LABEL[r.segment]}
                >
                  <SegmentDot segment={r.segment} />
                </td>
                <td className="tabular py-2.5 px-2 text-right text-secondary-foreground">
                  {fmtInt(r.start)}
                </td>
                <td className="tabular py-2.5 px-2 text-right">
                  <span
                    className={link}
                    onClick={() =>
                      dr.hires(
                        `New hires · ${GROUP_SHORT[r.segment]}`,
                        (h) => h.group === r.segment,
                      )
                    }
                  >
                    {fmtInt(r.hires)}
                  </span>
                </td>
                <td className="tabular py-2.5 px-2 text-right">
                  <span
                    className={link}
                    onClick={() =>
                      dr.exits(
                        `Exits · ${GROUP_SHORT[r.segment]}`,
                        (t) => t.group === r.segment,
                      )
                    }
                  >
                    {fmtInt(r.terms)}
                  </span>
                </td>
                <td className="tabular py-2.5 px-2 text-right font-semibold">
                  <span
                    className={link}
                    onClick={() =>
                      dr.employees(
                        `Headcount · ${GROUP_SHORT[r.segment]}`,
                        (e) => e.group === r.segment,
                      )
                    }
                  >
                    {fmtInt(r.hc)}
                  </span>
                </td>
                <td
                  className={cx(
                    "tabular py-2.5 px-2 text-right font-medium",
                    change > 0
                      ? "text-[#237a35]"
                      : change < 0
                        ? "text-[#b4232c]"
                        : "",
                  )}
                >
                  {fmtDelta(change)}
                </td>
                <td className="py-2.5 pl-2 text-right">
                  <span
                    className={cx(
                      "tabular inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
                      hot
                        ? "bg-[#fdecec] text-[#b4232c]"
                        : "bg-[#e9f7ec] text-[#237a35]",
                    )}
                  >
                    {fmtPct(r.volRate)}
                  </span>
                </td>
              </tr>
            );
          })}
          <tr className="font-semibold">
            <td className="py-2.5 pr-2">Total</td>
            <td className="tabular py-2.5 px-2 text-right text-secondary-foreground">
              {fmtInt(tot.start)}
            </td>
            <td className="tabular py-2.5 px-2 text-right">
              {fmtInt(tot.hires)}
            </td>
            <td className="tabular py-2.5 px-2 text-right">
              {fmtInt(tot.terms)}
            </td>
            <td className="tabular py-2.5 px-2 text-right">{fmtInt(tot.hc)}</td>
            <td className="tabular py-2.5 px-2 text-right">
              {fmtDelta(tot.hc - tot.start)}
            </td>
            <td className="tabular py-2.5 pl-2 text-right">
              {fmtPct(model.kpi.volTurnover)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
