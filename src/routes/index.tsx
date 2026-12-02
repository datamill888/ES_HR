import { useAuth, useUser } from "@incorta/auth/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertCircle, LogOut, Printer, RefreshCw } from "lucide-react";
import { useMemo } from "react";
import { z } from "zod";

import {
  AttritionView,
  DefinitionsView,
  ExecutiveView,
  HiringView,
  WorkforceView,
} from "@/components/hr/views";
import { cx } from "@/components/hr/ui";
import { getHrData } from "@/lib/hr/hr.functions";
import { availableYears, buildModel, type Scope } from "@/lib/hr/model";
import {
  SEGMENT_COLOR,
  SEGMENT_SHORT,
  SEGMENTS,
  formatDate,
  type Segment,
} from "@/lib/hr/shared";

const TABS = [
  { id: "summary", label: "Executive Summary" },
  { id: "workforce", label: "Workforce" },
  { id: "hiring", label: "Hiring" },
  { id: "attrition", label: "Attrition" },
  { id: "definitions", label: "Definitions" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const searchSchema = z.object({
  tab: z
    .enum(["summary", "workforce", "hiring", "attrition", "definitions"])
    .optional()
    .catch(undefined),
  seg: z.array(z.enum(SEGMENTS)).optional().catch(undefined),
  scope: z.enum(["core", "all"]).optional().catch(undefined),
  year: z.number().int().min(2000).max(2100).optional().catch(undefined),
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

function Header({
  asOf,
  onRefresh,
  refreshing,
}: {
  asOf: string | null;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <header className="bg-white">
      <div className="mx-auto flex max-w-[1600px] items-center gap-5 px-6 py-4">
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
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-es-blue px-3 text-sm font-medium text-white hover:bg-es-blue-dark"
            title="Print or save this view as a PDF for the board pack"
          >
            <Printer className="size-4" />
            <span className="hidden md:inline">Board PDF</span>
          </button>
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

  const data = query.data;
  const years = useMemo(() => (data ? availableYears(data) : []), [data]);
  const tab: TabId = search.tab ?? "summary";
  const segments = useMemo(() => (search.seg ?? []) as Segment[], [search.seg]);
  const scope: Scope = search.scope ?? "core";
  const year =
    search.year && years.includes(search.year)
      ? search.year
      : (years[0] ?? new Date().getUTCFullYear());

  const model = useMemo(
    () => (data ? buildModel(data, { segments, scope, year }) : null),
    [data, segments, scope, year],
  );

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
        onRefresh={() => void query.refetch()}
        refreshing={query.isFetching}
      />

      <div className="no-print sticky top-0 z-20 border-b border-border bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-2 px-6">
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
              {(["core", "all"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => set({ scope: v === "core" ? undefined : v })}
                  className={cx(
                    "rounded-full px-3",
                    scope === v
                      ? "bg-es-navy text-white"
                      : "text-secondary-foreground",
                  )}
                  title={
                    v === "core"
                      ? "Excludes craft and union positions (board view)"
                      : "Includes craft and union positions"
                  }
                >
                  {v === "core" ? "Core workforce" : "All incl. craft"}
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
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1600px] px-6 py-6">
        {/* Printed pages carry the active filters so a board PDF is self-describing. */}
        {model && (
          <div className="mb-4 hidden text-xs text-secondary-foreground print:block">
            {TABS.find((t) => t.id === tab)?.label} ·{" "}
            {segments.length
              ? segments.map((s) => SEGMENT_SHORT[s]).join(", ")
              : "All segments"}{" "}
            ·{" "}
            {scope === "core"
              ? "Core workforce (excl. craft & union)"
              : "All employees incl. craft"}{" "}
            · {year}
          </div>
        )}
        {query.isError ? (
          <div className="flex items-start gap-3 rounded-xl border border-[#ffccc7] bg-[#fff5f5] p-5 text-sm">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-[#b4232c]" />
            <div>
              <div className="font-semibold text-es-ink">
                HR data didn't load
              </div>
              <p className="mt-1 text-secondary-foreground">
                {(query.error as Error)?.message ?? "Unknown error"}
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
        ) : tab === "definitions" ? (
          <DefinitionsView model={model} />
        ) : (
          <ExecutiveView model={model} history={data.hireHistory} />
        )}
      </main>

      <footer className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-6 pb-8 text-[11px] uppercase tracking-[0.12em] text-secondary-foreground">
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
