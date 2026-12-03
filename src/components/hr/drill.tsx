import { X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { Model } from "@/lib/hr/model";
import {
  CATEGORIES,
  CATEGORY_COLOR,
  GROUP_BY_LABEL,
  GROUP_COLOR,
  GROUP_SHORT,
  formatDate,
  yearsBetween,
  type GroupKey,
  type TermRow,
} from "@/lib/hr/shared";

import { DrillContext, type DrillSpec } from "./drill-context";
import { fmtInt } from "./format";
import { DataTable } from "./tables";
import { TransfersDetail } from "./transfers";
import { hireColumns, rosterColumns, termColumns } from "./views";

function Chip({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-2.5 py-1 text-xs">
      {color && (
        <span className="size-2 rounded-[2px]" style={{ background: color }} />
      )}
      <span className="text-secondary-foreground">{label}</span>
      <b className="tabular text-es-ink">{fmtInt(value)}</b>
    </span>
  );
}

function countTop<T>(rows: T[], key: (r: T) => string, n = 6) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r) || "—";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
}

function Summary({ spec, model }: { spec: DrillSpec; model: Model }) {
  if (spec.kind === "note" || spec.kind === "transfers") return null;
  const rows = spec.rows as { group: GroupKey }[];
  const groups = countTop(rows, (r) => r.group, 10);
  const sections: { title: string; chips: ReactNode[] }[] = [];
  if (groups.length > 1)
    sections.push({
      title: `By ${GROUP_BY_LABEL[model.groupBy].toLowerCase()}`,
      chips: groups.map(([k, v]) => (
        <Chip
          key={k}
          label={GROUP_SHORT[k as GroupKey] ?? k}
          value={v}
          color={GROUP_COLOR[k as GroupKey]}
        />
      )),
    });
  if (spec.kind === "exits") {
    const cats = CATEGORIES.map(
      (c) => [c, spec.rows.filter((r) => r.category === c).length] as const,
    ).filter(([, v]) => v);
    if (cats.length > 1)
      sections.push({
        title: "By type",
        chips: cats.map(([c, v]) => (
          <Chip key={c} label={c} value={v} color={CATEGORY_COLOR[c]} />
        )),
      });
    sections.push({
      title: "Top reasons",
      chips: countTop(spec.rows, (r) => r.reason, 5).map(([k, v]) => (
        <Chip key={k} label={k} value={v} />
      )),
    });
  } else {
    const r = spec.rows as { title: string; location: string }[];
    sections.push({
      title: "Top job titles",
      chips: countTop(r, (x) => x.title, 5).map(([k, v]) => (
        <Chip key={k} label={k} value={v} />
      )),
    });
    sections.push({
      title: "Top sites",
      chips: countTop(r, (x) => x.location, 5).map(([k, v]) => (
        <Chip key={k} label={k} value={v} />
      )),
    });
  }
  return (
    <div className="grid gap-3 border-b border-separator px-6 py-4 lg:grid-cols-3">
      {sections.map((s) => (
        <div key={s.title}>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground">
            {s.title}
          </div>
          <div className="flex flex-wrap gap-1.5">{s.chips}</div>
        </div>
      ))}
    </div>
  );
}

function Body({
  spec,
  model,
  allTerms,
}: {
  spec: DrillSpec;
  model: Model;
  allTerms: TermRow[];
}) {
  const left = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of allTerms)
      if (t.id && (!m.get(t.id) || t.terminationDate > m.get(t.id)!))
        m.set(t.id, t.terminationDate);
    return m;
  }, [allTerms]);
  if (spec.kind === "transfers")
    return <TransfersDetail model={model} group={spec.group} />;
  if (spec.kind === "note")
    return (
      <p className="px-6 py-5 text-sm leading-relaxed text-secondary-foreground">
        {spec.text}
      </p>
    );
  const file = spec.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (spec.kind === "employees")
    return (
      <DataTable
        rows={spec.rows.map((r) => ({
          ...r,
          tenure: yearsBetween(r.hireDate, model.asOf ?? ""),
        }))}
        columns={rosterColumns}
        initialSort={{ key: "name", dir: "asc" }}
        filename={`es-${file}`}
        pageSize={25}
        searchPlaceholder="Search name, title, site, department…"
      />
    );
  if (spec.kind === "hires")
    return (
      <DataTable
        rows={spec.rows.map((h) => {
          const d = left.get(h.id);
          return {
            ...h,
            status: d && d >= h.hireDate ? `Left ${formatDate(d)}` : "Active",
          };
        })}
        columns={hireColumns}
        initialSort={{ key: "hireDate", dir: "desc" }}
        filename={`es-${file}`}
        pageSize={25}
        searchPlaceholder="Search name, title, site…"
      />
    );
  return (
    <DataTable
      rows={spec.rows.map((t) => ({
        ...t,
        tenure: yearsBetween(t.hireDate, t.terminationDate),
      }))}
      columns={termColumns}
      initialSort={{ key: "terminationDate", dir: "desc" }}
      filename={`es-${file}`}
      pageSize={25}
      searchPlaceholder="Search name, title, reason…"
    />
  );
}

/** Side panel listing the records behind any clicked chart element. */
export function DrillProvider({
  model,
  allTerms,
  children,
}: {
  model: Model | null;
  allTerms: TermRow[];
  children: ReactNode;
}) {
  // The open list belongs to the model it was built from; when filters change
  // the model changes and the stale list closes by itself.
  const [state, setState] = useState<{ spec: DrillSpec; model: Model } | null>(
    null,
  );
  const open = useCallback(
    (d: DrillSpec) => model && setState({ spec: d, model }),
    [model],
  );
  const close = useCallback(() => setState(null), []);
  const spec = state && state.model === model ? state.spec : null;
  useEffect(() => {
    if (!spec) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [spec, close]);

  const count =
    spec && spec.kind !== "note" && spec.kind !== "transfers"
      ? spec.rows.length
      : null;
  const noun =
    spec?.kind === "employees"
      ? "employees"
      : spec?.kind === "hires"
        ? "hires"
        : "exits";
  return (
    <DrillContext.Provider value={open}>
      {children}
      {spec && model && (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={spec.title}
        >
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="absolute inset-0 bg-es-navy/30 backdrop-blur-[1px]"
          />
          <div className="relative flex h-full w-[min(1200px,94vw)] flex-col overflow-hidden bg-es-canvas shadow-2xl">
            <div className="es-rule" />
            <div className="flex items-start gap-4 bg-white px-6 py-4">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-es-green">
                  Detail
                </div>
                <h2 className="text-xl font-semibold text-es-ink">
                  {spec.title}
                </h2>
                <p className="text-sm text-secondary-foreground">
                  {count != null && (
                    <>
                      <b className="text-es-ink">{fmtInt(count)}</b> {noun}
                      {spec.subtitle ? " · " : ""}
                    </>
                  )}
                  {spec.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                className="ml-auto inline-flex size-9 items-center justify-center rounded-lg text-secondary-foreground hover:bg-secondary hover:text-es-ink"
                aria-label="Close detail"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="bg-white">
              <Summary spec={spec} model={model} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-6">
              <div className="rounded-xl bg-white p-4 shadow-[0_0_0_1px_var(--border)]">
                <Body
                  key={spec.title + (count ?? "")}
                  spec={spec}
                  model={model}
                  allTerms={allTerms}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </DrillContext.Provider>
  );
}
