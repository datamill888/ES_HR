// Board pack content: one data model feeds both the PowerPoint and the PDF,
// so the two files always show the same numbers. Pure functions, client-safe.

import type { BoardContent } from "./board-update";
import { DEFAULT_BOARD_CONTENT } from "./board-update";
import type { Model, Scope } from "./model";
import {
  BOARD_REPORTED_VOL_TURNOVER,
  CATEGORIES,
  CATEGORY_COLOR,
  HISTORY_GROUP_SEGMENT,
  GROUP_BY_LABEL,
  GROUP_COLOR,
  GROUP_LABEL,
  GROUP_SHORT,
  SEGMENTS,
  formatDate,
  monthLabel,
  type Category,
  type HireHistoryRow,
  type GroupKey,
} from "./shared";

export interface Series {
  name: string;
  color: string; // #RRGGBB
  values: number[];
}

export interface DeckSegmentRow {
  segment: GroupKey;
  label: string;
  short: string;
  color: string;
  start: number;
  hires: number;
  terms: number;
  end: number;
  change: number;
  volRate: number | null;
  notes: string[];
}

export interface DeckKpi {
  label: string;
  value: string;
  sub: string;
  color: string;
}

export interface Deck {
  title: string;
  period: string; // "2026 YTD" / "FY 2025"
  meetingLabel: string; // Board Update reporting period, or period
  asOf: string; // formatted date
  startLabel: string;
  endLabel: string;
  scopeLabel: string;
  segmentsLabel: string;
  /** "Business unit" or "Division". */
  groupLabel: string;
  notes: BoardContent;
  notesUpdated: string | null;
  turnover: {
    labels: string[];
    reported: (number | null)[];
    live: (number | null)[];
    threshold: number;
  };
  bridge: {
    labels: string[];
    totals: string[];
    base: number[];
    segments: Series[];
    other: number[];
  };
  segmentRows: DeckSegmentRow[];
  kpis: DeckKpi[];
  hcTrend: { labels: string[]; series: Series[] };
  monthlyHires: { labels: string[]; series: Series[] };
  monthlyExits: { labels: string[]; series: Series[] };
  hireHistory: { labels: string[]; series: Series[] };
  topReasons: { name: string; value: number; color: string }[];
  topSites: { name: string; value: number }[];
  exitKpis: DeckKpi[];
  hireKpis: DeckKpi[];
  definitions: [string, string][];
}

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number | null, d = 1) =>
  n == null || !Number.isFinite(n) ? "—" : `${n.toFixed(d)}%`;
const share = (n: number | null) =>
  n == null || !Number.isFinite(n) ? "—" : `${Math.round(n * 100)}%`;
const signed = (n: number) =>
  n > 0 ? `+${int(n)}` : n < 0 ? `(${int(-n)})` : "0";

export function periodLabel(m: Model) {
  return m.periodEnd < `${m.year}-12-31` ? `${m.year} YTD` : `FY ${m.year}`;
}

export function buildDeck(
  m: Model,
  opts: {
    scope: Scope;
    segmentsFiltered: boolean;
    history: HireHistoryRow[];
    notes: BoardContent | null;
    notesPeriod?: string;
    notesUpdated?: string | null;
    /** Extra active filters, e.g. "PSS · Craft - union". */
    viewLabel?: string;
  },
): Deck {
  const k = m.kpi;
  const period = periodLabel(m);
  const segs = m.segments;

  // ---- turnover (board-reported history + live)
  const live = new Map(m.turnoverByYear.map((t) => [t.year.slice(0, 4), t]));
  const years = [
    ...new Set([...Object.keys(BOARD_REPORTED_VOL_TURNOVER), ...live.keys()]),
  ].sort();
  const turnover = {
    labels: years.map((y) => (live.get(y)?.partial ? `${y} YTD` : y)),
    reported: years.map((y) => BOARD_REPORTED_VOL_TURNOVER[y] ?? null),
    live: years.map((y) => {
      const v = live.get(y)?.voluntary;
      return v == null ? null : Math.round(v * 100) / 100;
    }),
    threshold: 10,
  };

  // ---- bridge
  const sum = (f: (b: Model["bridge"][number]) => number) =>
    m.bridge.reduce((a, b) => a + f(b), 0);
  const start = sum((b) => b.start);
  const terms = sum((b) => b.terms);
  const hires = sum((b) => b.hires);
  const other = sum((b) => b.other);
  const end = sum((b) => b.end);
  const afterTerms = start - terms;
  const afterHires = afterTerms + hires;
  const by = (s: GroupKey, key: "start" | "terms" | "hires" | "end") =>
    m.bridge.find((b) => b.segment === s)?.[key] ?? 0;
  const bridge = {
    labels: [
      `Opening ${formatDate(m.startDate)}`,
      "Terminations",
      "New hires",
      "Transfers & reclass",
      `Current ${formatDate(m.endDate)}`,
    ],
    totals: [
      int(start),
      signed(-terms),
      signed(hires),
      signed(other),
      int(end),
    ],
    base: [
      0,
      afterTerms,
      afterTerms,
      Math.min(afterHires, afterHires + other),
      0,
    ],
    segments: segs
      .map((s) => ({
        name: GROUP_SHORT[s],
        color: GROUP_COLOR[s],
        values: [
          by(s, "start"),
          by(s, "terms"),
          by(s, "hires"),
          0,
          by(s, "end"),
        ],
      }))
      .filter((x) => x.values.some((v) => v)),
    other: [0, 0, 0, Math.abs(other), 0],
  };

  // ---- segment rows with auto notes
  const segmentRows: DeckSegmentRow[] = m.hcBySegment
    .filter((r) => r.start || r.hc || r.hires || r.terms)
    .map((r) => {
      const change = r.hc - r.start;
      const notes = [
        `Headcount ${int(r.start)} to ${int(r.hc)} (${change >= 0 ? "+" : "-"}${int(Math.abs(change))})`,
        `${int(r.hires)} hires · ${int(r.terms)} exits`,
        `Voluntary turnover ${pct(r.volRate)}${r.volRate != null ? (r.volRate < 10 ? " — under 10%" : " — above 10%") : ""}`,
      ];
      return {
        segment: r.segment,
        label: GROUP_LABEL[r.segment],
        short: GROUP_SHORT[r.segment],
        color: GROUP_COLOR[r.segment],
        start: r.start,
        hires: r.hires,
        terms: r.terms,
        end: r.hc,
        change,
        volRate: r.volRate,
        notes,
      };
    });

  // ---- KPIs
  const kpis: DeckKpi[] = [
    {
      label: "Headcount",
      value: int(k.headcount),
      sub: `${signed(k.netChange)} vs ${formatDate(m.startDate)}`,
      color: "#0078AE",
    },
    {
      label: `New hires · ${period}`,
      value: int(k.hires),
      sub: `${(k.hires / m.monthsElapsed).toFixed(1)} per month`,
      color: "#54B948",
    },
    {
      label: `Exits · ${period}`,
      value: int(k.terms),
      sub: `${int(k.voluntary)} vol · ${int(k.involuntary)} invol · ${int(k.retirement)} retire`,
      color: "#203864",
    },
    {
      label: "Voluntary turnover",
      value: pct(k.volTurnover),
      sub: "annualized",
      color:
        k.volTurnover != null && k.volTurnover >= 10 ? "#B4232C" : "#54B948",
    },
    {
      label: "Avg tenure",
      value: k.avgTenure == null ? "—" : `${k.avgTenure.toFixed(1)} yrs`,
      sub: `median ${k.medianTenure?.toFixed(1) ?? "—"} yrs`,
      color: "#7030A0",
    },
    {
      label: "Age 55+",
      value: share(k.retirementEligible),
      sub: `${share(k.age60plus)} are 60+`,
      color: "#ED7D31",
    },
  ];

  // ---- trends
  const hcTrend = {
    labels: m.hcTrend.map((p) => monthLabel(p.date.slice(0, 7))),
    series: segs.map((s) => ({
      name: GROUP_SHORT[s],
      color: GROUP_COLOR[s],
      values: m.hcTrend.map((p) => p[s] ?? 0),
    })),
  };
  const months = m.monthly.map((x) => x.month);
  const hireIdx = new Map(months.map((mo, i) => [mo, i]));
  const monthlyHires = {
    labels: months.map(monthLabel),
    series: segs.map((s) => {
      const values = months.map(() => 0);
      for (const h of m.hires) {
        if (h.group !== s) continue;
        const i = hireIdx.get(h.hireDate.slice(0, 7));
        if (i != null) values[i]++;
      }
      return { name: GROUP_SHORT[s], color: GROUP_COLOR[s], values };
    }),
  };
  const monthlyExits = {
    labels: months.map(monthLabel),
    series: CATEGORIES.map((c: Category) => ({
      name: c,
      color: CATEGORY_COLOR[c],
      values: m.monthly.map((x) => x[c]),
    })),
  };

  const hy = [
    ...new Set(opts.history.flatMap((h) => Object.keys(h.years))),
  ].sort();
  const hireHistory = {
    labels: hy,
    series: SEGMENTS.filter((s) => m.buSegments.includes(s)).map((s) => ({
      name: GROUP_SHORT[s],
      color: GROUP_COLOR[s],
      values: hy.map((y) =>
        opts.history
          .filter((h) => HISTORY_GROUP_SEGMENT[h.group] === s)
          .reduce((a, h) => a + (h.years[y] ?? 0), 0),
      ),
    })),
  };

  const exitKpis: DeckKpi[] = [
    {
      label: `Exits · ${period}`,
      value: int(k.terms),
      sub: `${(k.terms / m.monthsElapsed).toFixed(1)} per month`,
      color: "#203864",
    },
    {
      label: "Voluntary",
      value: int(k.voluntary),
      sub: `${share(k.terms ? k.voluntary / k.terms : null)} of exits`,
      color: CATEGORY_COLOR.Voluntary,
    },
    {
      label: "Involuntary",
      value: int(k.involuntary),
      sub: `${share(k.terms ? k.involuntary / k.terms : null)} of exits`,
      color: CATEGORY_COLOR.Involuntary,
    },
    {
      label: "Voluntary turnover",
      value: pct(k.volTurnover),
      sub: `total ${pct(k.totalTurnover)} · annualized`,
      color: "#B4232C",
    },
  ];
  const hireKpis: DeckKpi[] = [
    {
      label: `New hires · ${period}`,
      value: int(k.hires),
      sub: `${(k.hires / m.monthsElapsed).toFixed(1)} per month`,
      color: "#54B948",
    },
    {
      label: "Still employed",
      value: share(
        k.firstYearAttrition == null ? null : 1 - k.firstYearAttrition,
      ),
      sub: `${int(k.hireRetained)} retained · ${int(k.hireLeft)} left`,
      color: "#0078AE",
    },
    {
      label: "Hire-to-exit ratio",
      value: k.terms ? `${(k.hires / k.terms).toFixed(2)}×` : "—",
      sub: `${int(k.hires)} hires vs ${int(k.terms)} exits`,
      color: "#203864",
    },
    {
      label: "Top hiring site",
      value: m.breakdown.hireLocation[0]
        ? int(m.breakdown.hireLocation[0].value)
        : "—",
      sub: m.breakdown.hireLocation[0]?.name ?? "",
      color: "#ED7D31",
    },
  ];

  return {
    title: "Human Resources Update",
    period,
    meetingLabel: opts.notesPeriod?.trim() || period,
    asOf: formatDate(m.asOf),
    startLabel: formatDate(m.startDate),
    endLabel: formatDate(m.endDate),
    groupLabel: GROUP_BY_LABEL[m.groupBy],
    scopeLabel: opts.scope === "core" ? "Excl. craft & union" : "All employees",
    segmentsLabel:
      (opts.segmentsFiltered
        ? segs.map((s) => GROUP_SHORT[s]).join(", ")
        : "All segments") + (opts.viewLabel ? ` · ${opts.viewLabel}` : ""),
    notes: opts.notes ?? DEFAULT_BOARD_CONTENT,
    notesUpdated: opts.notesUpdated ?? null,
    turnover,
    bridge,
    segmentRows,
    kpis,
    hcTrend: { ...hcTrend, series: nonZero(hcTrend.series) },
    monthlyHires: { ...monthlyHires, series: nonZero(monthlyHires.series) },
    monthlyExits: { ...monthlyExits, series: nonZero(monthlyExits.series) },
    hireHistory: { ...hireHistory, series: nonZero(hireHistory.series) },
    topReasons: m.breakdown.termReason.slice(0, 8).map((r) => ({
      name: r.name,
      value: r.value,
      color: CATEGORY_COLOR[r.category],
    })),
    topSites: m.breakdown.hireLocation.slice(0, 8),
    exitKpis,
    hireKpis,
    definitions: [
      [
        "Headcount",
        "Distinct employees in Catalog_HR.Headcount at the snapshot; excludes records without a business unit, terminated employees and “Union” job titles (original Headcount app definition).",
      ],
      [
        "Excl. craft & union",
        "Optional view removing craft and union classes (C1–C4, UN, S2; “Craft”/“-Union” employee classes).",
      ],
      [
        "Voluntary turnover %",
        "Voluntary exits ÷ average month-end headcount, annualized for partial years. Years before 2025 are board-reported figures.",
      ],
      [
        "Transfers & reclass",
        "Headcount change not explained by hires and exits: internal moves between divisions and record corrections.",
      ],
      [
        "New-hire retention",
        "Share of hires in the period with no later termination record.",
      ],
      [
        "No-starts",
        "Anyone terminated within 5 days of their hire date is excluded from both new hires and exits.",
      ],
      [
        "Segments",
        "WM: Waste Mgmt & Canada · D&D: Decommissioning · Fed Svcs / Intl: Federal, Intl, Nuclear Svcs · ESNS: units 20000–28000 · Corporate.",
      ],
      [
        "Source",
        "Incorta Catalog_HR (Headcount, NewHireCombined, Termination, NewHireTrending), read live as the signed-in user.",
      ],
    ],
  };
}

const nonZero = (ss: Series[]) => ss.filter((x) => x.values.some((v) => v));

/** "#0078AE" → "0078AE" for PowerPoint. */
export const hex = (c: string) => c.replace("#", "").toUpperCase();
