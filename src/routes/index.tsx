import { useAuth, useUser } from "@incorta/auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Download,
  FileDown,
  LogOut,
  Presentation,
  RefreshCw,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";

import {
  AttritionView,
  DefinitionsView,
  ExecutiveView,
  HiringView,
  WorkforceView,
} from "@/components/hr/views";
import {
  BoardPackContext,
  type BoardPackApi,
  type PackKind,
} from "@/components/hr/export/context";
import { DrillProvider } from "@/components/hr/drill";
import {
  ReasonCategoriesDialog,
  ReasonEditorProvider,
} from "@/components/hr/reason-categories";
import { cx } from "@/components/hr/ui";
import { normalizeContent } from "@/lib/hr/board-update";
import { getBoardUpdate } from "@/lib/hr/board-update.functions";
import { getHrData, getRosterAt } from "@/lib/hr/hr.functions";
import { getReasonMap } from "@/lib/hr/reason-map.functions";
import { getPtoData } from "@/lib/hr/pto.functions";
import { PtoView } from "@/components/hr/pto-view";
import {
  asOfPayload,
  availableYears,
  buildModel,
  snapshotOnOrBefore,
  type Scope,
} from "@/lib/hr/model";
import {
  BLANK_CLASS,
  NO_TYPE,
  CLASS_GROUPS,
  CLASS_CODE_LABEL,
  DIVISIONS,
  SEGMENT_COLOR,
  SEGMENT_SHORT,
  SEGMENTS,
  applyReasonMap,
  classCodeName,
  formatDate,
  type ClassGroup,
  type ReasonMap,
  type Division,
  type Segment,
} from "@/lib/hr/shared";

const TABS = [
  { id: "summary", label: "Executive Summary" },
  { id: "workforce", label: "Workforce" },
  { id: "hiring", label: "Hiring" },
  { id: "attrition", label: "Attrition" },
  { id: "pto", label: "PTO" },
  { id: "definitions", label: "Definitions" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const searchSchema = z.object({
  tab: z
    .enum(["summary", "workforce", "hiring", "attrition", "pto", "definitions"])
    .optional()
    .catch(undefined),
  seg: z.array(z.enum(SEGMENTS)).optional().catch(undefined),
  scope: z.enum(["core", "all"]).optional().catch(undefined),
  div: z.array(z.enum(DIVISIONS)).optional().catch(undefined),
  cls: z.array(z.enum(CLASS_GROUPS)).optional().catch(undefined),
  ec: z.array(z.string().max(80)).max(80).optional().catch(undefined),
  et: z.array(z.string().max(80)).max(40).optional().catch(undefined),
  hb: z.enum(["recorded"]).optional().catch(undefined),
  by: z.enum(["segment", "division"]).optional().catch(undefined),
  year: z.number().int().min(2000).max(2100).optional().catch(undefined),
  asof: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "HR Command Center · EnergySolutions" },
      {
        name: "description",
        content:
          "EnergySolutions workforce, hiring and attrition — live from Incorta Catalog_HR.",
      },
      { property: "og:title", content: "HR Command Center · EnergySolutions" },
    ],
  }),
  component: CommandCenter,
});

function UserMenu() {
  const user = useUser();
  const { signOut } = useAuth();
  if (!user) return null;
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="hidden text-secondary-foreground lg:inline">
        {user.name ?? user.sub}
      </span>
      <button
        type="button"
        onClick={() => void signOut()}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-secondary-foreground hover:bg-secondary hover:text-es-ink"
        title="Sign out"
      >
        <LogOut className="size-4" />
        <span className="sr-only">Sign out</span>
      </button>
    </div>
  );
}

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function BoardPackMenu({ pack }: { pack: BoardPackApi | null }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useOutsideClose(open, close);
  const item = (
    kind: PackKind,
    icon: React.ReactNode,
    label: string,
    sub: string,
  ) => (
    <button
      type="button"
      role="menuitem"
      disabled={!pack || !!pack.busy}
      onClick={() => {
        pack?.run(kind);
        setOpen(false);
      }}
      className="flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left hover:bg-secondary disabled:opacity-50"
    >
      <span className="mt-0.5 text-es-blue">{icon}</span>
      <span>
        <span className="block text-sm font-medium text-es-ink">{label}</span>
        <span className="block text-xs text-secondary-foreground">{sub}</span>
      </span>
    </button>
  );
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={!pack}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-es-blue px-3 text-sm font-medium text-white hover:bg-es-blue-dark disabled:opacity-60"
        title="Download the board pack as PowerPoint or PDF"
      >
        <Download className={cx("size-4", pack?.busy && "animate-bounce")} />
        <span className="hidden md:inline">
          {pack?.busy
            ? pack.busy.startsWith("pto")
              ? "Building PTO deck…"
              : "Building board pack…"
            : "Board pack"}
        </span>
        <ChevronDown className="size-3.5 opacity-80" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-border bg-white p-1.5 shadow-lg"
        >
          {item(
            "pptx",
            <Presentation className="size-4" />,
            "PowerPoint deck (.pptx)",
            "8 editable slides with native charts",
          )}
          {item(
            "pdf",
            <FileDown className="size-4" />,
            "PDF deck",
            "Same 8 slides, 16:9, ready to send",
          )}
          <div className="mx-3 my-1 border-t border-separator" />
          {item(
            "pto-pptx",
            <Presentation className="size-4" />,
            "PTO deck (.pptx)",
            "Balances, usage, tiers, HRMs and who is at cap",
          )}
          {item(
            "pto-pdf",
            <FileDown className="size-4" />,
            "PTO deck (PDF)",
            "Same PTO slides as a PDF",
          )}
          <div className="border-t border-separator px-3 pb-1 pt-2 text-[11px] text-secondary-foreground">
            Uses the filters shown and the latest saved Board Update.
          </div>
        </div>
      )}
      {pack?.error && (
        <div className="absolute right-0 z-40 mt-2 w-72 rounded-lg bg-[#fdecec] px-3 py-2 text-xs text-[#b4232c] shadow">
          Couldn't build the board pack: {pack.error}
        </div>
      )}
    </div>
  );
}

function MultiSelect<T extends string>({
  label,
  options,
  value,
  onChange,
  optionLabel = (o) => o,
  title,
}: {
  label: string;
  options: readonly T[];
  value: T[];
  onChange: (v: T[]) => void;
  optionLabel?: (o: T) => string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useOutsideClose(open, close);
  const summary = !value.length
    ? "All"
    : value.length === 1
      ? value[0]
      : `${value.length} selected`;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={title}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
          value.length
            ? "border-es-blue bg-es-blue/10 text-es-blue"
            : "border-border bg-white text-es-ink",
        )}
      >
        <span className="text-secondary-foreground">{label}:</span> {summary}
        <ChevronDown className="size-3.5 opacity-70" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 max-h-[70vh] w-72 overflow-y-auto rounded-xl border border-border bg-white p-1.5 shadow-lg">
          {options.map((o) => {
            const on = value.includes(o);
            return (
              <button
                key={o}
                type="button"
                onClick={() =>
                  onChange(on ? value.filter((v) => v !== o) : [...value, o])
                }
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-secondary"
              >
                <span
                  className={cx(
                    "inline-flex size-4 items-center justify-center rounded border",
                    on
                      ? "border-es-blue bg-es-blue text-white"
                      : "border-border",
                  )}
                >
                  {on && <Check className="size-3" />}
                </span>
                {optionLabel(o)}
              </button>
            );
          })}
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="mt-1 w-full border-t border-separator px-2.5 pt-2 text-left text-xs font-medium text-es-blue"
            >
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Header({
  asOf,
  onRefresh,
  refreshing,
  pack,
}: {
  asOf: string | null;
  onRefresh: () => void;
  refreshing: boolean;
  pack: BoardPackApi | null;
}) {
  return (
    <header className="bg-white">
      <div className="mx-auto flex items-center gap-5 px-6 py-4">
        <img
          src="/energysolutions-logo.png"
          alt="EnergySolutions"
          className="h-9 w-auto sm:h-10"
        />
        <div className="h-10 w-px bg-border" />
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-light leading-tight tracking-tight text-es-blue sm:text-[26px]">
            HR Command Center
          </h1>
          <p className="truncate text-xs text-secondary-foreground">
            Workforce · Hiring · Attrition{" "}
            {asOf ? (
              <>
                — data as of <b className="text-es-ink">{formatDate(asOf)}</b>
              </>
            ) : null}
          </p>
        </div>
        <div className="no-print ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-secondary-foreground hover:bg-secondary hover:text-es-ink"
            title="Reload data"
          >
            <RefreshCw className={cx("size-4", refreshing && "animate-spin")} />
            <span className="hidden md:inline">Refresh</span>
          </button>
          <BoardPackMenu pack={pack} />
          <UserMenu />
        </div>
      </div>
      <div className="es-rule" />
    </header>
  );
}

function Skeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-[104px] rounded-xl bg-white" />
        ))}
      </div>
      <div className="h-40 rounded-xl bg-white" />
      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <div className="h-[420px] rounded-xl bg-white" />
        <div className="h-[420px] rounded-xl bg-white" />
      </div>
    </div>
  );
}

function CommandCenter() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const query = useQuery({
    queryKey: ["hr-command-center"],
    queryFn: () => getHrData(),
    staleTime: 5 * 60_000,
  });

  // How each termination reason counts (shared, editable). Until it loads the
  // dashboard waits, so turnover never flashes the built-in figure.
  const reasonQuery = useQuery({
    queryKey: ["reason-map"],
    queryFn: () => getReasonMap(),
    staleTime: 60_000,
  });
  const reasonMap = useMemo<ReasonMap>(
    () => reasonQuery.data?.map ?? {},
    [reasonQuery.data],
  );
  const reasonReady = !reasonQuery.isPending;
  const raw = query.data;
  const latestDate = raw?.asOf ?? null;
  const firstDate = raw?.snapshots[0]?.date ?? null;
  // "As of" a past date: everything is cut off at that day and the roster
  // comes from the last headcount snapshot on or before it.
  const asOfReq =
    search.asof && latestDate && search.asof < latestDate ? search.asof : null;
  const snapDate = raw && asOfReq ? snapshotOnOrBefore(raw, asOfReq) : null;
  const rosterQuery = useQuery({
    queryKey: ["hr-roster", snapDate],
    queryFn: () => getRosterAt({ data: { date: snapDate! } }),
    enabled: !!snapDate,
    staleTime: 5 * 60_000,
  });
  // `base` keeps every exit as loaded; `data` applies the reason categories.
  const base = useMemo(() => {
    if (!raw) return undefined;
    if (!asOfReq) return raw;
    if (!snapDate) return asOfPayload(raw, asOfReq, []);
    return rosterQuery.data
      ? asOfPayload(raw, asOfReq, rosterQuery.data)
      : undefined;
  }, [raw, asOfReq, snapDate, rosterQuery.data]);
  const data = useMemo(
    () =>
      base && reasonReady
        ? { ...base, terms: applyReasonMap(base.terms, reasonMap) }
        : undefined,
    [base, reasonReady, reasonMap],
  );
  const allTerms = useMemo(
    () => (raw ? applyReasonMap(raw.terms, reasonMap) : []),
    [raw, reasonMap],
  );
  const [reasonOpen, setReasonOpen] = useState(false);
  const years = useMemo(() => (data ? availableYears(data) : []), [data]);
  const tab: TabId = search.tab ?? "summary";
  // PTO loads the first time its tab is opened.
  const [ptoWanted, setPtoWanted] = useState(false);
  useEffect(() => {
    if (tab === "pto") setPtoWanted(true);
  }, [tab]);
  const ptoQuery = useQuery({
    queryKey: ["hr-pto"],
    queryFn: () => getPtoData(),
    enabled: ptoWanted || tab === "pto",
    staleTime: 5 * 60_000,
  });
  const segments = useMemo(() => (search.seg ?? []) as Segment[], [search.seg]);
  const scope: Scope = search.scope ?? "all";
  const divisions = useMemo(
    () => (search.div ?? []) as Division[],
    [search.div],
  );
  const groupBy = search.by ?? "segment";
  const classes = useMemo(
    () => (search.cls ?? []) as ClassGroup[],
    [search.cls],
  );
  const classCodes = useMemo(() => search.ec ?? [], [search.ec]);
  // Employee class codes present in the data (headcount, hires, exits).
  const classCodeOptions = useMemo(() => {
    if (!raw) return classCodes;
    const set = new Set<string>(classCodes);
    for (const r of raw.roster) set.add(r.classCode);
    for (const h of raw.hires) set.add(h.classCode);
    for (const t of raw.terms)
      if (t.terminationDate >= "2025-01-01") set.add(t.classCode);
    for (const p of raw.snapshots) set.add(p.classCode);
    const rank = (c: string) =>
      c === BLANK_CLASS ? 3 : CLASS_CODE_LABEL[c] ? 0 : /\s/.test(c) ? 2 : 1;
    return [...set].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }, [raw, classCodes]);
  const types = useMemo(() => search.et ?? [], [search.et]);
  const basis = search.hb ?? "restated";
  // Employment types present in headcount (hires/exits take the person's type).
  const typeOptions = useMemo(() => {
    if (!raw) return types;
    const set = new Set<string>(types);
    for (const p of raw.snapshots) set.add(p.employmentType);
    for (const h of raw.hires) set.add(h.employmentType);
    for (const t of raw.terms)
      if (t.terminationDate >= "2025-01-01") set.add(t.employmentType);
    return [...set].sort(
      (a, b) =>
        Number(a === NO_TYPE) - Number(b === NO_TYPE) || a.localeCompare(b),
    );
  }, [raw, types]);
  const year =
    search.year && years.includes(search.year)
      ? search.year
      : (years[0] ?? new Date().getUTCFullYear());

  const model = useMemo(
    () =>
      data
        ? buildModel(data, {
            segments,
            scope,
            year,
            divisions,
            classes,
            classCodes,
            types,
            basis,
            groupBy,
          })
        : null,
    [
      data,
      segments,
      scope,
      year,
      divisions,
      classes,
      classCodes,
      types,
      basis,
      groupBy,
    ],
  );
  // Turnover under a candidate reason mapping, for the editor's preview.
  const previewTurnover = useCallback(
    (map: ReasonMap) => {
      if (!base) return { vol: null, total: null };
      const m = buildModel(
        { ...base, terms: applyReasonMap(base.terms, map) },
        {
          segments,
          scope,
          year,
          divisions,
          classes,
          classCodes,
          types,
          groupBy,
        },
      );
      return { vol: m.kpi.volTurnover, total: m.kpi.totalTurnover };
    },
    [
      base,
      segments,
      scope,
      year,
      divisions,
      classes,
      classCodes,
      types,
      groupBy,
    ],
  );
  const viewLabel = [
    divisions.length ? `Division: ${divisions.join(", ")}` : "",
    classes.length ? `Class group: ${classes.join(", ")}` : "",
    classCodes.length ? `Employee class: ${classCodes.join(", ")}` : "",
    types.length ? `Employee type: ${types.join(", ")}` : "",
    basis === "recorded" ? "Headcount as recorded" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const qc = useQueryClient();
  const [busy, setBusy] = useState<PackKind | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const run = useCallback(
    (kind: PackKind) => {
      if (!model || !data || busy) return;
      setBusy(kind);
      setPackError(null);
      void (async () => {
        try {
          if (kind === "pto-pptx" || kind === "pto-pdf") {
            const pto = await qc.fetchQuery({
              queryKey: ["hr-pto"],
              queryFn: () => getPtoData(),
              staleTime: 5 * 60_000,
            });
            const { buildPtoPack } = await import(
              "@/components/hr/export/run"
            );
            await buildPtoPack(kind === "pto-pptx" ? "pptx" : "pdf", {
              model,
              pto,
              filterLine: [
                segments.length
                  ? segments.map((x) => SEGMENT_SHORT[x]).join(", ")
                  : "All segments",
                scope === "core" ? "Excl. craft & union" : "All employees",
                viewLabel,
              ]
                .filter(Boolean)
                .join(" · "),
            });
            return;
          }
          const notes = await qc
            .fetchQuery({
              queryKey: ["board-update"],
              queryFn: () => getBoardUpdate(),
              staleTime: 30_000,
            })
            .catch(() => null);
          const { buildBoardPack } = await import("@/components/hr/export/run");
          await buildBoardPack(kind, {
            model,
            scope,
            segmentsFiltered: segments.length > 0,
            viewLabel,
            history: data.hireHistory,
            notes: notes?.latest
              ? normalizeContent(notes.latest.content)
              : null,
            notesPeriod: notes?.latest?.period ?? "",
            notesUpdated: notes?.latest?.createdAt ?? null,
          });
        } catch (e) {
          setPackError((e as Error)?.message || "Unknown error");
          setTimeout(() => setPackError(null), 8000);
        } finally {
          setBusy(null);
        }
      })();
    },
    [model, data, busy, qc, scope, segments, viewLabel],
  );
  const pack: BoardPackApi | null = model
    ? { run, busy, error: packError }
    : null;
  const filtersActive =
    segments.length > 0 ||
    divisions.length > 0 ||
    classes.length > 0 ||
    classCodes.length > 0 ||
    types.length > 0 ||
    basis !== "restated" ||
    !!asOfReq ||
    scope !== "all";

  const set = (patch: Partial<z.infer<typeof searchSchema>>) =>
    void navigate({
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
    });

  const toggleSeg = (s: Segment) => {
    const next = segments.includes(s)
      ? segments.filter((x) => x !== s)
      : [...segments, s];
    set({
      seg:
        next.length && next.length < SEGMENTS.length
          ? (next as (typeof SEGMENTS)[number][])
          : undefined,
    });
  };

  return (
    <div className="min-h-screen bg-es-canvas">
      <Header
        asOf={data?.asOf ?? null}
        onRefresh={() => {
          void query.refetch();
          if (snapDate) void rosterQuery.refetch();
          if (ptoQuery.data) void ptoQuery.refetch();
        }}
        refreshing={query.isFetching}
        pack={pack}
      />

      <div className="no-print sticky top-0 z-20 border-b border-border bg-white/95 backdrop-blur">
        <div className="mx-auto flex flex-wrap items-center gap-x-6 gap-y-2 px-6">
          <nav
            className="-mb-px flex gap-1 overflow-x-auto"
            aria-label="Sections"
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  set({ tab: t.id === "summary" ? undefined : t.id })
                }
                className={cx(
                  "whitespace-nowrap border-b-[3px] px-3 py-3 text-sm font-medium transition-colors",
                  tab === t.id
                    ? "border-es-green text-es-blue"
                    : "border-transparent text-secondary-foreground hover:text-es-ink",
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-3 py-2">
            <div
              className="inline-flex h-8 items-center rounded-full border border-border bg-white p-0.5 text-xs font-medium"
              role="group"
              aria-label="Group charts by"
            >
              <span className="px-2 text-secondary-foreground">Group by</span>
              {(["segment", "division"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={groupBy === v}
                  onClick={() => set({ by: v === "segment" ? undefined : v })}
                  className={cx(
                    "h-full rounded-full px-3",
                    groupBy === v
                      ? "bg-es-blue text-white"
                      : "text-secondary-foreground hover:text-es-ink",
                  )}
                >
                  {v === "segment" ? "Business unit" : "Division"}
                </button>
              ))}
            </div>
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Segments"
            >
              {SEGMENTS.map((s) => {
                const on = !segments.length || segments.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleSeg(s)}
                    aria-pressed={on}
                    className={cx(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                      on
                        ? "border-transparent text-white"
                        : "border-border bg-white text-secondary-foreground",
                    )}
                    style={on ? { background: SEGMENT_COLOR[s] } : undefined}
                  >
                    {SEGMENT_SHORT[s]}
                  </button>
                );
              })}
            </div>
            <div
              className="inline-flex h-8 rounded-full border border-border bg-white p-0.5 text-xs font-medium"
              role="group"
              aria-label="Workforce scope"
            >
              {(["all", "core"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => set({ scope: v === "all" ? undefined : v })}
                  className={cx(
                    "rounded-full px-3",
                    scope === v
                      ? "bg-es-navy text-white"
                      : "text-secondary-foreground",
                  )}
                  title={
                    v === "core"
                      ? "Excludes craft and union positions (as in the board deck)"
                      : "All employees, as in the Headcount app"
                  }
                >
                  {v === "core" ? "Excl. craft & union" : "All employees"}
                </button>
              ))}
            </div>
            <label
              className={cx(
                "inline-flex h-8 items-center gap-1.5 rounded-full border pl-3 pr-1 text-xs font-medium",
                asOfReq
                  ? "border-es-blue bg-es-blue/10 text-es-blue"
                  : "border-border bg-white text-es-ink",
              )}
              title="Show the dashboard as it stood on a past date"
            >
              <span className="text-secondary-foreground">As of</span>
              <input
                type="date"
                value={asOfReq ?? latestDate ?? ""}
                min={firstDate ?? undefined}
                max={latestDate ?? undefined}
                onChange={(e) => {
                  const v = e.target.value;
                  set({
                    asof: v && latestDate && v < latestDate ? v : undefined,
                    year: undefined,
                  });
                }}
                className="h-7 bg-transparent text-xs outline-none"
                aria-label="As of date"
              />
              {asOfReq && (
                <button
                  type="button"
                  onClick={() => set({ asof: undefined, year: undefined })}
                  className="inline-flex size-6 items-center justify-center rounded-full hover:bg-white"
                  title="Back to latest data"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </label>
            <div
              className="inline-flex h-8 items-center rounded-full border border-border bg-white p-0.5 text-xs font-medium"
              role="group"
              aria-label="Headcount basis"
              title="Past snapshots: as SuccessFactors recorded them that day (matches what the weekly report showed that day), or with termination dates entered afterwards applied (default)"
            >
              {(["restated", "recorded"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={basis === v}
                  onClick={() =>
                    set({ hb: v === "recorded" ? "recorded" : undefined })
                  }
                  className={cx(
                    "h-full rounded-full px-3",
                    basis === v
                      ? "bg-es-navy text-white"
                      : "text-secondary-foreground hover:text-es-ink",
                  )}
                >
                  {v === "recorded" ? "As recorded" : "With later terms"}
                </button>
              ))}
            </div>
            <select
              value={year}
              onChange={(e) =>
                set({
                  year:
                    Number(e.target.value) === years[0]
                      ? undefined
                      : Number(e.target.value),
                })
              }
              className="h-8 rounded-full border border-border bg-white px-3 text-xs font-medium"
              aria-label="Year"
            >
              {years.map((y, i) => (
                <option key={y} value={y}>
                  {i === 0 ? `${y} YTD` : `FY ${y}`}
                </option>
              ))}
            </select>
            <MultiSelect
              label="Division"
              options={DIVISIONS}
              value={divisions}
              onChange={(v) => set({ div: v.length ? v : undefined })}
            />
            <MultiSelect
              label="Class group"
              options={CLASS_GROUPS}
              value={classes}
              onChange={(v) => set({ cls: v.length ? v : undefined })}
            />
            <MultiSelect
              label="Employee class"
              title="Employee class codes, as in the Terminations app (C1, S1, FR…)"
              options={classCodeOptions}
              value={classCodes}
              optionLabel={classCodeName}
              onChange={(v) => set({ ec: v.length ? v : undefined })}
            />
            <MultiSelect
              label="Employee type"
              title="Employment type from Headcount (US - Regular Full-Time, Union, Temporary…). Hires and exits use the person's most recent headcount record."
              options={typeOptions}
              value={types}
              onChange={(v) => set({ et: v.length ? v : undefined })}
            />
            {filtersActive && (
              <button
                type="button"
                onClick={() =>
                  set({
                    seg: undefined,
                    scope: undefined,
                    div: undefined,
                    cls: undefined,
                    ec: undefined,
                    et: undefined,
                    hb: undefined,
                    asof: undefined,
                  })
                }
                className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-medium text-secondary-foreground hover:text-es-ink"
                title="Clear all filters"
              >
                <X className="size-3.5" /> Reset
              </button>
            )}
          </div>
        </div>
      </div>

      <BoardPackContext.Provider value={pack}>
        <ReasonEditorProvider
          onOpen={() => setReasonOpen(true)}
          dialog={
            <ReasonCategoriesDialog
              open={reasonOpen}
              onClose={() => setReasonOpen(false)}
              terms={base?.terms ?? []}
              state={reasonQuery.data}
              year={year}
              preview={previewTurnover}
            />
          }
        >
          <DrillProvider model={model} allTerms={allTerms}>
            <main className="mx-auto px-6 py-6">
              {/* Printed pages carry the active filters so a board PDF is self-describing. */}
              {model && (
                <div className="mb-4 hidden text-xs text-secondary-foreground print:block">
                  {TABS.find((t) => t.id === tab)?.label} ·{" "}
                  {segments.length
                    ? segments.map((s) => SEGMENT_SHORT[s]).join(", ")
                    : "All segments"}{" "}
                  · {scope === "core" ? "Excl. craft & union" : "All employees"}{" "}
                  · {year}
                  {viewLabel ? ` · ${viewLabel}` : ""}
                </div>
              )}
              {asOfReq && data && (
                <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-es-blue/30 bg-es-blue/5 px-4 py-2.5 text-sm">
                  <span className="font-semibold text-es-blue">
                    Viewing as of {formatDate(asOfReq)}
                  </span>
                  <span className="text-secondary-foreground">
                    Hires and exits through {formatDate(asOfReq)}; headcount and
                    roster from the {formatDate(snapDate)} snapshot,{" "}
                    {basis === "recorded"
                      ? "as recorded that day."
                      : "with terminations entered later applied."}
                  </span>
                  <button
                    type="button"
                    onClick={() => set({ asof: undefined, year: undefined })}
                    className="ml-auto text-xs font-medium text-es-blue hover:underline"
                  >
                    Back to latest ({formatDate(latestDate)})
                  </button>
                </div>
              )}
              {!!raw?.warnings?.length && (
                <div className="mb-4 flex items-start gap-3 rounded-xl border border-[#f5d08a] bg-[#fff8e6] px-4 py-2.5 text-sm">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#b7791f]" />
                  <div>
                    <span className="font-semibold text-es-ink">
                      Catalog_HR changed:{" "}
                    </span>
                    <span className="text-secondary-foreground">
                      {raw.warnings.join(" ")} Figures that depend on it may be
                      incomplete until the column is restored.
                    </span>
                  </div>
                </div>
              )}
              {query.isError || rosterQuery.isError ? (
                <div className="flex items-start gap-3 rounded-xl border border-[#ffccc7] bg-[#fff5f5] p-5 text-sm">
                  <AlertCircle className="mt-0.5 size-5 shrink-0 text-[#b4232c]" />
                  <div>
                    <div className="font-semibold text-es-ink">
                      HR data didn't load
                    </div>
                    <p className="mt-1 text-secondary-foreground">
                      {((query.error ?? rosterQuery.error) as Error)?.message ??
                        "Unknown error"}
                    </p>
                    <button
                      type="button"
                      onClick={() => void query.refetch()}
                      className="mt-3 rounded-lg bg-es-blue px-3 py-1.5 font-medium text-white"
                    >
                      Try again
                    </button>
                  </div>
                </div>
              ) : !model || !data ? (
                <Skeleton />
              ) : tab === "workforce" ? (
                <WorkforceView model={model} />
              ) : tab === "hiring" ? (
                <HiringView
                  model={model}
                  history={data.hireHistory}
                  allTerms={data.terms}
                />
              ) : tab === "attrition" ? (
                <AttritionView model={model} />
              ) : tab === "pto" ? (
                <PtoView
                  model={model}
                  pto={ptoQuery.data}
                  loading={ptoQuery.isLoading}
                  error={ptoQuery.error as Error | null}
                  onRetry={() => void ptoQuery.refetch()}
                />
              ) : tab === "definitions" ? (
                <DefinitionsView model={model} />
              ) : (
                <ExecutiveView model={model} history={data.hireHistory} />
              )}
            </main>
          </DrillProvider>
        </ReasonEditorProvider>
      </BoardPackContext.Provider>

      <footer className="mx-auto flex flex-wrap items-center justify-between gap-2 px-6 pb-8 text-[11px] uppercase tracking-[0.12em] text-secondary-foreground">
        <span>Proprietary and confidential</span>
        <span>
          EnergySolutions · Source: Incorta Catalog_HR
          {data
            ? ` · loaded ${new Date(data.loadedAt).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC`
            : ""}
        </span>
      </footer>
    </div>
  );
}
