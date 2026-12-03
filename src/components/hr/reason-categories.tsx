// Editor for how each termination reason counts (Voluntary, Involuntary,
// Retirement, Other, Excluded). Shared by everyone; drives voluntary turnover.

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { ReasonMapState } from "@/lib/hr/reason-map";
import { saveReasonMapFn } from "@/lib/hr/reason-map.functions";
import {
  CATEGORY_COLOR,
  REASON_CATEGORIES,
  defaultReasonCategory,
  formatDate,
  type ReasonCategory,
  type ReasonMap,
  type TermRow,
} from "@/lib/hr/shared";

import { fmt1, fmtInt } from "./format";
import { cx } from "./ui";

const COLOR: Record<ReasonCategory, string> = {
  ...CATEGORY_COLOR,
  Excluded: "#C0392B",
};

export const ReasonEditorContext = createContext<(() => void) | null>(null);

/** Opens the reason-category editor; null outside the provider. */
export function useReasonEditor() {
  return useContext(ReasonEditorContext);
}

/** Button that opens the editor (renders nothing outside the provider). */
export function DefineTurnoverButton({ className }: { className?: string }) {
  const open = useReasonEditor();
  if (!open) return null;
  return (
    <button
      type="button"
      onClick={open}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-medium text-es-ink hover:border-es-blue hover:text-es-blue",
        className,
      )}
    >
      <SlidersHorizontal className="size-3.5" /> Define turnover by reason
    </button>
  );
}

interface ReasonInfo {
  code: string;
  description: string;
  yearCount: number;
  total: number;
  builtIn: ReasonCategory;
}

function reasonsOf(terms: TermRow[], year: number): ReasonInfo[] {
  const by = new Map<
    string,
    { descs: Map<string, number>; yearCount: number; total: number }
  >();
  const y = String(year);
  for (const t of terms) {
    if (t.terminationDate < "2025-01-01") continue;
    const e = by.get(t.reasonCode) ?? {
      descs: new Map(),
      yearCount: 0,
      total: 0,
    };
    e.total++;
    if (t.terminationDate.startsWith(y)) e.yearCount++;
    e.descs.set(t.reason, (e.descs.get(t.reason) ?? 0) + 1);
    by.set(t.reasonCode, e);
  }
  return [...by]
    .map(([code, e]) => ({
      code,
      description: [...e.descs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? code,
      yearCount: e.yearCount,
      total: e.total,
      builtIn: defaultReasonCategory(code),
    }))
    .sort((a, b) => b.total - a.total);
}

export function ReasonCategoriesDialog({
  open,
  onClose,
  terms,
  state,
  year,
  preview,
}: {
  open: boolean;
  onClose: () => void;
  /** All exits as loaded (before any re-categorization). */
  terms: TermRow[];
  state: ReasonMapState | undefined;
  year: number;
  /** Voluntary and total turnover % for the current view under a mapping. */
  preview: (map: ReasonMap) => { vol: number | null; total: number | null };
}) {
  const qc = useQueryClient();
  const saved = useMemo(() => state?.map ?? {}, [state]);
  const [draft, setDraft] = useState<ReasonMap>(saved);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<ReasonCategory | "changed" | null>(null);
  useEffect(() => {
    if (open) setDraft(saved); // eslint-disable-line react-hooks/set-state-in-effect -- reset the draft each time the dialog opens
  }, [open, saved]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const reasons = useMemo(() => reasonsOf(terms, year), [terms, year]);
  const changedBy = useMemo(
    () => new Map((state?.changes ?? []).map((c) => [c.code, c])),
    [state],
  );
  const eff = (r: ReasonInfo) => draft[r.code] ?? r.builtIn;
  const dirty = reasons.filter(
    (r) => (draft[r.code] ?? r.builtIn) !== (saved[r.code] ?? r.builtIn),
  );
  const now = useMemo(() => preview(saved), [preview, saved]);
  const next = useMemo(() => preview(draft), [preview, draft]);

  const save = useMutation({
    mutationFn: () =>
      saveReasonMapFn({
        data: {
          changes: dirty.map((r) => ({
            code: r.code,
            category: eff(r) === r.builtIn ? null : eff(r),
          })),
        },
      }),
    onSuccess: (data) => {
      qc.setQueryData(["reason-map"], data);
      onClose();
    },
  });

  if (!open) return null;
  const needle = q.trim().toLowerCase();
  const rows = reasons.filter(
    (r) =>
      (!needle ||
        r.code.toLowerCase().includes(needle) ||
        r.description.toLowerCase().includes(needle)) &&
      (!only || (only === "changed" ? eff(r) !== r.builtIn : eff(r) === only)),
  );
  const totals = REASON_CATEGORIES.map((c) => ({
    c,
    n: reasons.filter((r) => eff(r) === c).reduce((a, r) => a + r.yearCount, 0),
  }));
  const pct = (v: number | null) => (v == null ? "—" : `${fmt1(v)}%`);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Termination reason categories"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-es-navy/30 backdrop-blur-[1px]"
      />
      <div className="relative flex max-h-[92vh] w-[min(1100px,96vw)] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="es-rule" />
        <div className="flex items-start gap-4 px-6 pt-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-es-green">
              Turnover definition
            </div>
            <h2 className="text-xl font-semibold text-es-ink">
              Termination reason categories
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-secondary-foreground">
              Choose how each reason counts. Voluntary turnover = exits whose
              reason is <b>Voluntary</b> ÷ average headcount, annualized.{" "}
              <b>Excluded</b> reasons are not counted as exits at all. Saved for
              everyone; applies to every chart and the board pack.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto inline-flex size-9 items-center justify-center rounded-lg text-secondary-foreground hover:bg-secondary hover:text-es-ink"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-6 py-3">
          <div className="mr-2 rounded-lg bg-es-blue/5 px-3 py-1.5 text-sm">
            Voluntary turnover (current view):{" "}
            <b className="text-es-ink">{pct(now.vol)}</b>
            {dirty.length > 0 && (
              <>
                {" "}
                → <b className="text-es-blue">{pct(next.vol)}</b>
              </>
            )}
            <span className="text-secondary-foreground">
              {" "}
              · total {pct(dirty.length ? next.total : now.total)}
            </span>
          </div>
          {totals.map(({ c, n }) => (
            <button
              key={c}
              type="button"
              onClick={() => setOnly(only === c ? null : c)}
              className={cx(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs",
                only === c ? "border-es-blue bg-es-blue/10" : "border-border",
              )}
              title={`Exits in ${year} mapped to ${c}`}
            >
              <span
                className="size-2 rounded-[2px]"
                style={{ background: COLOR[c] }}
              />
              {c} <b className="tabular">{fmtInt(n)}</b>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOnly(only === "changed" ? null : "changed")}
            className={cx(
              "inline-flex h-7 items-center rounded-full border px-2.5 text-xs",
              only === "changed"
                ? "border-es-blue bg-es-blue/10"
                : "border-border",
            )}
          >
            Changed from built-in
          </button>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search reason…"
            className="ml-auto h-8 w-56 rounded-lg border border-border px-3 text-sm outline-none focus:border-es-blue"
          />
        </div>

        {state && !state.available && (
          <div className="mx-6 mb-2 flex items-start gap-2 rounded-lg border border-[#ffccc7] bg-[#fff5f5] px-3 py-2 text-sm">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#b4232c]" />
            {state.error} The built-in categories are in use.
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-white text-left text-xs text-secondary-foreground shadow-[0_1px_0_var(--border)]">
              <tr>
                <th className="py-2 pr-3 font-semibold">Reason</th>
                <th className="py-2 pr-3 text-right font-semibold">{year}</th>
                <th className="py-2 pr-3 text-right font-semibold">
                  Since 2025
                </th>
                <th className="py-2 pr-3 font-semibold">Built-in</th>
                <th className="py-2 pr-3 font-semibold">Counts as</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const cur = eff(r);
                const changed = cur !== (saved[r.code] ?? r.builtIn);
                const who = changedBy.get(r.code);
                return (
                  <tr
                    key={r.code}
                    className={cx(
                      "border-b border-separator",
                      changed && "bg-[#fff8e6]",
                    )}
                  >
                    <td className="py-1.5 pr-3">
                      <div className="font-medium text-es-ink">
                        {r.description}
                      </div>
                      <div className="text-xs text-secondary-foreground">
                        {r.code !== r.description && `Code ${r.code}`}
                        {who &&
                          `${r.code !== r.description ? " · " : ""}Set to ${who.category} by ${who.updatedBy}, ${formatDate(who.updatedAt.slice(0, 10))}`}
                      </div>
                    </td>
                    <td className="tabular py-1.5 pr-3 text-right">
                      {fmtInt(r.yearCount)}
                    </td>
                    <td className="tabular py-1.5 pr-3 text-right text-secondary-foreground">
                      {fmtInt(r.total)}
                    </td>
                    <td className="py-1.5 pr-3 text-xs text-secondary-foreground">
                      {r.builtIn}
                    </td>
                    <td className="py-1.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-[2px]"
                          style={{ background: COLOR[cur] }}
                        />
                        <select
                          value={cur}
                          onChange={(e) => {
                            const v = e.target.value as ReasonCategory;
                            setDraft((d) => {
                              const n = { ...d };
                              if (v === r.builtIn) delete n[r.code];
                              else n[r.code] = v;
                              return n;
                            });
                          }}
                          className="h-8 rounded-lg border border-border bg-white px-2 text-sm"
                          aria-label={`Category for ${r.description}`}
                        >
                          {REASON_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        {cur !== r.builtIn && (
                          <button
                            type="button"
                            title="Back to built-in"
                            onClick={() =>
                              setDraft((d) => {
                                const n = { ...d };
                                delete n[r.code];
                                return n;
                              })
                            }
                            className="inline-flex size-7 items-center justify-center rounded-md text-secondary-foreground hover:bg-secondary"
                          >
                            <RotateCcw className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-secondary-foreground"
                  >
                    No reasons match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-separator px-6 py-3">
          <span className="text-sm text-secondary-foreground">
            {dirty.length
              ? `${dirty.length} unsaved change${dirty.length > 1 ? "s" : ""}`
              : "No changes"}
          </span>
          {save.isError && (
            <span className="text-sm text-[#b4232c]">
              {(save.error as Error)?.message || "Save failed"}
            </span>
          )}
          <button
            type="button"
            onClick={() => setDraft({})}
            disabled={!Object.keys(draft).length}
            className="ml-auto h-9 rounded-lg px-3 text-sm font-medium text-secondary-foreground hover:bg-secondary disabled:opacity-40"
          >
            Reset all to built-in
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-border px-4 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => save.mutate()}
            disabled={!dirty.length || save.isPending || !state?.available}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-es-blue px-4 text-sm font-medium text-white disabled:opacity-40"
          >
            {save.isPending && <Loader2 className="size-4 animate-spin" />}
            Save for everyone
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReasonEditorProvider({
  children,
  dialog,
  onOpen,
}: {
  children: ReactNode;
  dialog: ReactNode;
  onOpen: () => void;
}) {
  return (
    <ReasonEditorContext.Provider value={onOpen}>
      {children}
      {dialog}
    </ReasonEditorContext.Provider>
  );
}
