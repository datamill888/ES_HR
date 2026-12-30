// Board pack layout: every slide is described once, in inches on a 13.333 × 7.5
// (16:9) page, as a list of primitives. The PowerPoint and PDF renderers draw
// the same list, so the two files match element for element.

import type { Deck, Series } from "@/lib/hr/deck";
import { normalizeContent, parseBody } from "@/lib/hr/board-update";

export const W = 13.333;
export const H = 7.5;
export const M = 0.5; // side margin

export const C = {
  blue: "#0078AE",
  green: "#54B948",
  navy: "#0B2A4A",
  ink: "#1F2933",
  muted: "#5B6770",
  faint: "#8A949C",
  line: "#D5DBE0",
  panel: "#F4F7F9",
  white: "#FFFFFF",
  red: "#B4232C",
};

export interface Run {
  text: string;
  size: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  /** Hollow-square bullet as on the board slide. */
  bullet?: boolean;
  indent?: number; // inches
  spaceBefore?: number; // points
}

export type ChartSpec =
  | {
      type: "stacked";
      labels: string[];
      series: Series[];
      /** Invisible base series (waterfall). */
      base?: number[];
      /** Total printed above each bar. */
      totals?: string[];
      max: number;
      showValues: boolean;
      legend: boolean;
    }
  | {
      type: "line";
      labels: string[];
      series: (Omit<Series, "values"> & {
        values: (number | null)[];
        dashed?: boolean;
      })[];
      min: number;
      max: number;
      threshold?: { value: number; label: string; color: string };
      format: (v: number) => string;
    }
  | { type: "donut"; labels: string[]; values: number[]; colors: string[] }
  | { type: "hbar"; labels: string[]; values: number[]; colors: string[] };

export type El =
  | {
      kind: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: string;
      line?: string;
      lineW?: number;
      radius?: number;
    }
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      width: number;
      dash?: boolean;
    }
  | { kind: "image"; x: number; y: number; w: number; h: number; data: string }
  | {
      kind: "text";
      x: number;
      y: number;
      w: number;
      h: number;
      runs: Run[];
      align?: "left" | "center" | "right";
      valign?: "top" | "middle" | "bottom";
      font?: "light" | "body";
    }
  | {
      kind: "chart";
      x: number;
      y: number;
      w: number;
      h: number;
      chart: ChartSpec;
    }
  | {
      kind: "table";
      x: number;
      y: number;
      w: number;
      colW: number[]; // fractions summing to 1
      rowH: number;
      header: string[];
      rows: { cells: string[]; color?: string; bold?: boolean }[];
      align: ("left" | "right" | "center")[];
    };

export interface SlideSpec {
  els: El[];
}

/** Plot-area insets (inches) shared by both renderers so labels line up. */
export const PLOT = {
  stacked: { l: 0.15, r: 0.15, t: 0.35, b: 0.55 },
  stackedLegend: { l: 0.15, r: 0.15, t: 0.35, b: 0.85 },
  line: { l: 0.5, r: 0.3, t: 0.3, b: 0.75 },
  hbar: { l: 2.6, r: 0.5, t: 0.1, b: 0.1 },
  gap: 0.6, // bar gap as fraction of bar width
};

export function plotBox(
  x: number,
  y: number,
  w: number,
  h: number,
  ins: { l: number; r: number; t: number; b: number },
) {
  return {
    x: x + ins.l,
    y: y + ins.t,
    w: w - ins.l - ins.r,
    h: h - ins.t - ins.b,
  };
}

export function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10])
    if (m * p >= v) return m * p;
  return 10 * p;
}

// ---------------------------------------------------------------- frame

export function frame(
  deck: { asOf: string },
  logo: string,
  n: number,
  title: string,
  subtitle?: string,
): El[] {
  return [
    {
      kind: "text",
      x: M,
      y: 0.28,
      w: 10.2,
      h: 0.7,
      runs: [{ text: title, size: 30, color: C.blue }],
      font: "light",
      valign: "middle",
    },
    { kind: "image", x: W - M - 1.9, y: 0.36, w: 1.9, h: 0.48, data: logo },
    {
      kind: "line",
      x1: M,
      y1: 1.05,
      x2: 9.2,
      y2: 1.05,
      color: C.blue,
      width: 3,
    },
    {
      kind: "line",
      x1: 9.2,
      y1: 1.05,
      x2: W - M,
      y2: 1.05,
      color: C.green,
      width: 3,
    },
    ...(subtitle
      ? [
          {
            kind: "text",
            x: M,
            y: 1.1,
            w: W - 2 * M,
            h: 0.32,
            runs: [{ text: subtitle, size: 11, color: C.muted }],
            valign: "middle",
          } as El,
        ]
      : []),
    {
      kind: "line",
      x1: M,
      y1: 6.98,
      x2: W - M,
      y2: 6.98,
      color: C.line,
      width: 0.75,
    },
    {
      kind: "text",
      x: M,
      y: 7.02,
      w: 4.5,
      h: 0.3,
      runs: [
        {
          text: `HR Command Center · data as of ${deck.asOf}`,
          size: 8,
          color: C.faint,
        },
      ],
      valign: "middle",
    },
    {
      kind: "text",
      x: W / 2 - 2.5,
      y: 7.02,
      w: 5,
      h: 0.3,
      runs: [
        {
          text: "PROPRIETARY AND CONFIDENTIAL",
          size: 8,
          color: C.muted,
          bold: true,
        },
      ],
      align: "center",
      valign: "middle",
    },
    {
      kind: "text",
      x: W - M - 1,
      y: 7.02,
      w: 1,
      h: 0.3,
      runs: [{ text: String(n), size: 9, color: C.muted }],
      align: "right",
      valign: "middle",
    },
  ];
}

export const sectionTitle = (x: number, y: number, w: number, text: string): El => ({
  kind: "text",
  x,
  y,
  w,
  h: 0.32,
  runs: [{ text, size: 13, color: C.navy, bold: true }],
  valign: "middle",
});

export function kpiRow(x: number, y: number, w: number, kpis: Deck["kpis"]): El[] {
  const gap = 0.18;
  const tw = (w - gap * (kpis.length - 1)) / kpis.length;
  return kpis.flatMap((k, i) => {
    const kx = x + i * (tw + gap);
    return [
      {
        kind: "rect",
        x: kx,
        y,
        w: tw,
        h: 1.05,
        fill: C.panel,
        line: C.line,
        lineW: 0.5,
      } as El,
      { kind: "rect", x: kx, y, w: 0.07, h: 1.05, fill: k.color } as El,
      {
        kind: "text",
        x: kx + 0.18,
        y: y + 0.08,
        w: tw - 0.25,
        h: 0.25,
        runs: [
          { text: k.label.toUpperCase(), size: 8, color: C.muted, bold: true },
        ],
      } as El,
      {
        kind: "text",
        x: kx + 0.18,
        y: y + 0.32,
        w: tw - 0.25,
        h: 0.42,
        runs: [{ text: k.value, size: 22, color: C.ink, bold: true }],
        valign: "middle",
      } as El,
      {
        kind: "text",
        x: kx + 0.18,
        y: y + 0.76,
        w: tw - 0.25,
        h: 0.24,
        runs: [{ text: k.sub, size: 8.5, color: C.muted }],
      } as El,
    ];
  });
}

const stackedMax = (series: Series[], base?: number[], extra?: number[]) => {
  const n = series[0]?.values.length ?? base?.length ?? 0;
  let mx = 0;
  for (let i = 0; i < n; i++) {
    const v =
      (base?.[i] ?? 0) +
      (extra?.[i] ?? 0) +
      series.reduce((a, s) => a + (s.values[i] ?? 0), 0);
    mx = Math.max(mx, v);
  }
  return mx;
};

const totalsOf = (series: Series[]) =>
  (series[0]?.values ?? []).map((_, i) =>
    series.reduce((a, s) => a + (s.values[i] ?? 0), 0).toLocaleString("en-US"),
  );

// ---------------------------------------------------------------- slides

export function buildSlides(deck: Deck, logo: string): SlideSpec[] {
  const slides: SlideSpec[] = [];
  const filterLine = `${deck.period} · ${deck.scopeLabel} · ${deck.segmentsLabel}`;

  // 1 — title
  slides.push({
    els: [
      { kind: "rect", x: 0, y: 0, w: W, h: H, fill: C.white },
      { kind: "image", x: M + 0.1, y: 1.15, w: 4.6, h: 1.163, data: logo },
      {
        kind: "line",
        x1: M + 0.1,
        y1: 2.85,
        x2: 8.6,
        y2: 2.85,
        color: C.blue,
        width: 4,
      },
      {
        kind: "line",
        x1: 8.6,
        y1: 2.85,
        x2: W - M,
        y2: 2.85,
        color: C.green,
        width: 4,
      },
      {
        kind: "text",
        x: M + 0.1,
        y: 3.15,
        w: 11,
        h: 0.9,
        runs: [{ text: "Human Resources Update", size: 40, color: C.blue }],
        font: "light",
        valign: "middle",
      },
      {
        kind: "text",
        x: M + 0.1,
        y: 4.05,
        w: 11,
        h: 0.5,
        runs: [
          {
            text: `Board of Directors · ${deck.meetingLabel}`,
            size: 20,
            color: C.navy,
          },
        ],
        valign: "middle",
      },
      {
        kind: "text",
        x: M + 0.1,
        y: 4.7,
        w: 11,
        h: 0.8,
        runs: [
          {
            text: `Workforce data as of ${deck.asOf} · ${filterLine}`,
            size: 12,
            color: C.muted,
          },
          {
            text: "Source: Incorta Catalog_HR, read live by the HR Command Center",
            size: 12,
            color: C.muted,
            spaceBefore: 4,
          },
        ],
      },
      { kind: "rect", x: 0, y: H - 0.42, w: W * 0.69, h: 0.42, fill: C.blue },
      {
        kind: "rect",
        x: W * 0.69,
        y: H - 0.42,
        w: W * 0.31,
        h: 0.42,
        fill: C.green,
      },
      {
        kind: "text",
        x: M,
        y: H - 0.42,
        w: W - 2 * M,
        h: 0.42,
        runs: [
          {
            text: "PROPRIETARY AND CONFIDENTIAL",
            size: 9,
            color: C.white,
            bold: true,
          },
        ],
        align: "center",
        valign: "middle",
      },
    ],
  });

  // 2 — HR update: notes + turnover
  {
    const runs: Run[] = [];
    const notes = normalizeContent(deck.notes);
    if (notes.headline.trim())
      runs.push({
        text: notes.headline.trim(),
        size: 15,
        color: C.blue,
        bold: true,
      });
    for (const sec of notes.sections) {
      const lines = parseBody(sec.body);
      if (!sec.title.trim() && !sec.headline.trim() && !lines.length) continue;
      if (sec.title.trim())
        runs.push({
          text: sec.title,
          size: 15,
          color: C.navy,
          bold: true,
          spaceBefore: runs.length ? 10 : 0,
        });
      if (sec.headline.trim())
        runs.push({
          text: sec.headline,
          size: 12.5,
          color: C.blue,
          bold: true,
          spaceBefore: 2,
        });
      let gap = 0;
      for (const l of lines) {
        if (l.kind === "gap") {
          gap = 5;
          continue;
        }
        runs.push(
          l.kind === "bullet"
            ? {
                text: l.text,
                size: 13,
                color: C.ink,
                bullet: true,
                indent: 0.3,
                spaceBefore: 3 + gap,
              }
            : { text: l.text, size: 12.5, color: C.ink, spaceBefore: 3 + gap },
        );
        gap = 0;
      }
    }
    const t = deck.turnover;
    const vals = [...t.reported, ...t.live].filter(
      (v): v is number => v != null,
    );
    const max = niceMax(Math.max(t.threshold * 1.3, ...vals) * 1.12);
    const bx = 6.75;
    const bw = W - M - bx;
    slides.push({
      els: [
        ...frame(deck, logo, 2, "Human Resources Update", deck.meetingLabel),
        { kind: "text", x: M, y: 1.6, w: 5.95, h: 5.2, runs },
        {
          kind: "rect",
          x: bx,
          y: 1.6,
          w: bw,
          h: 5.15,
          fill: C.white,
          line: C.green,
          lineW: 2,
        },
        {
          kind: "text",
          x: bx,
          y: 1.7,
          w: bw,
          h: 0.4,
          runs: [
            {
              text: "Voluntary Turnover %",
              size: 16,
              color: C.navy,
              bold: true,
            },
          ],
          align: "center",
          valign: "middle",
        },
        {
          kind: "chart",
          x: bx + 0.15,
          y: 2.15,
          w: bw - 0.3,
          h: 4.5,
          chart: {
            type: "line",
            labels: t.labels,
            series: [
              { name: "Board-reported", color: C.blue, values: t.reported },
              {
                name: "Live (Catalog_HR)",
                color: C.green,
                values: t.live,
                dashed: true,
              },
            ],
            min: 0,
            max,
            threshold: {
              value: t.threshold,
              label: `${t.threshold}% threshold`,
              color: C.red,
            },
            format: (v) => v.toFixed(2),
          },
        },
      ],
    });
  }

  // 3 — headcount bridge + segment notes
  {
    const b = deck.bridge;
    const max = niceMax(stackedMax(b.segments, b.base, b.other) * 1.08);
    const series: Series[] = [
      ...b.segments,
      ...(b.other.some((v) => v)
        ? [{ name: "Transfers", color: "#A5ADB4", values: b.other }]
        : []),
    ];
    const els: El[] = [
      ...frame(
        deck,
        logo,
        3,
        "Headcount Bridge",
        `${b.labels[0].replace("Opening ", "")} to ${deck.endLabel} · ${deck.scopeLabel} · ${deck.segmentsLabel}`,
      ),
      {
        kind: "chart",
        x: M,
        y: 1.55,
        w: 8.1,
        h: 5.3,
        chart: {
          type: "stacked",
          labels: b.labels,
          series,
          base: b.base,
          totals: b.totals,
          max,
          showValues: true,
          legend: true,
        },
      },
    ];
    const cx = 8.85;
    const cw = W - M - cx;
    const rows = deck.segmentRows;
    const gap = 0.1;
    const ch = Math.min(
      1.12,
      (5.25 - gap * (rows.length - 1)) / Math.max(rows.length, 1),
    );
    rows.forEach((r, i) => {
      const y = 1.6 + i * (ch + gap);
      els.push(
        { kind: "rect", x: cx, y, w: cw, h: ch, fill: C.panel },
        { kind: "rect", x: cx, y, w: 0.09, h: ch, fill: r.color },
        {
          kind: "text",
          x: cx + 0.2,
          y: y + 0.04,
          w: cw - 0.28,
          h: ch - 0.08,
          runs: [
            { text: r.label, size: 11.5, color: r.color, bold: true },
            ...r.notes.map((n) => ({
              text: n,
              size: 9.5,
              color: C.ink,
              spaceBefore: 1,
            })),
          ],
          valign: "middle",
        },
      );
    });
    slides.push({ els });
  }

  // 4 — workforce
  {
    const hc = deck.hcTrend;
    const max = niceMax(stackedMax(hc.series) * 1.1);
    const last = deck.segmentRows;
    slides.push({
      els: [
        ...frame(deck, logo, 4, "Workforce Overview", filterLine),
        ...kpiRow(M, 1.6, W - 2 * M, deck.kpis),
        sectionTitle(M, 2.85, 8, "Headcount by month and segment"),
        {
          kind: "chart",
          x: M,
          y: 3.15,
          w: 8.2,
          h: 3.7,
          chart: {
            type: "stacked",
            labels: hc.labels,
            series: hc.series,
            totals: totalsOf(hc.series),
            max,
            showValues: false,
            legend: true,
          },
        },
        sectionTitle(9.0, 2.85, 3.8, "Current headcount mix"),
        {
          kind: "chart",
          x: 9.0,
          y: 3.15,
          w: W - M - 9.0,
          h: 3.7,
          chart: {
            type: "donut",
            labels: last.map((r) => r.short),
            values: last.map((r) => r.end),
            colors: last.map((r) => r.color),
          },
        },
      ],
    });
  }

  // 5 — hiring
  {
    const mh = deck.monthlyHires;
    const hh = deck.hireHistory;
    const els: El[] = [
      ...frame(deck, logo, 5, "Hiring", filterLine),
      ...kpiRow(M, 1.6, W - 2 * M, deck.hireKpis),
      sectionTitle(M, 2.85, 6, `New hires by month · ${deck.period}`),
      {
        kind: "chart",
        x: M,
        y: 3.15,
        w: 6.05,
        h: 3.7,
        chart: {
          type: "stacked",
          labels: mh.labels,
          series: mh.series,
          totals: totalsOf(mh.series),
          max: niceMax(stackedMax(mh.series) * 1.12),
          showValues: false,
          legend: true,
        },
      },
    ];
    if (hh.labels.length) {
      els.push(
        sectionTitle(6.85, 2.85, 6, "New hires by year (NewHireTrending)"),
        {
          kind: "chart",
          x: 6.85,
          y: 3.15,
          w: W - M - 6.85,
          h: 3.7,
          chart: {
            type: "stacked",
            labels: hh.labels,
            series: hh.series,
            totals: totalsOf(hh.series),
            max: niceMax(stackedMax(hh.series) * 1.12),
            showValues: false,
            legend: true,
          },
        },
      );
    } else {
      els.push(sectionTitle(6.85, 2.85, 6, "Top hiring sites"), {
        kind: "chart",
        x: 6.85,
        y: 3.15,
        w: W - M - 6.85,
        h: 3.7,
        chart: {
          type: "hbar",
          labels: deck.topSites.map((s) => s.name),
          values: deck.topSites.map((s) => s.value),
          colors: deck.topSites.map(() => C.blue),
        },
      });
    }
    slides.push({ els });
  }

  // 6 — attrition
  {
    const me = deck.monthlyExits;
    const tr = deck.topReasons;
    slides.push({
      els: [
        ...frame(deck, logo, 6, "Attrition", filterLine),
        ...kpiRow(M, 1.6, W - 2 * M, deck.exitKpis),
        sectionTitle(M, 2.85, 6, `Exits by month and type · ${deck.period}`),
        {
          kind: "chart",
          x: M,
          y: 3.15,
          w: 6.05,
          h: 3.7,
          chart: {
            type: "stacked",
            labels: me.labels,
            series: me.series,
            totals: totalsOf(me.series),
            max: niceMax(stackedMax(me.series) * 1.12),
            showValues: false,
            legend: true,
          },
        },
        sectionTitle(6.85, 2.85, 6, "Top termination reasons"),
        {
          kind: "chart",
          x: 6.85,
          y: 3.15,
          w: W - M - 6.85,
          h: 3.7,
          chart: {
            type: "hbar",
            labels: tr.map((r) => r.name),
            values: tr.map((r) => r.value),
            colors: tr.map((r) => r.color),
          },
        },
      ],
    });
  }

  // 7 — scorecard
  {
    const rows = deck.segmentRows;
    const tot = rows.reduce(
      (a, r) => ({
        start: a.start + r.start,
        hires: a.hires + r.hires,
        terms: a.terms + r.terms,
        end: a.end + r.end,
      }),
      { start: 0, hires: 0, terms: 0, end: 0 },
    );
    const i = (n: number) => n.toLocaleString("en-US");
    const s = (n: number) => (n > 0 ? `+${i(n)}` : n < 0 ? `(${i(-n)})` : "0");
    const p = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);
    slides.push({
      els: [
        ...frame(deck, logo, 7, `${deck.groupLabel} Scorecard`, filterLine),
        {
          kind: "table",
          x: M,
          y: 1.65,
          w: W - 2 * M,
          colW: [0.3, 0.12, 0.11, 0.11, 0.12, 0.11, 0.13],
          rowH: 0.48,
          header: [
            deck.groupLabel,
            `Headcount ${deck.startLabel}`,
            "New hires",
            "Exits",
            `Headcount ${deck.endLabel}`,
            "Net change",
            "Vol. turnover",
          ],
          align: ["left", "right", "right", "right", "right", "right", "right"],
          rows: [
            ...rows.map((r) => ({
              cells: [
                r.label,
                i(r.start),
                i(r.hires),
                i(r.terms),
                i(r.end),
                s(r.change),
                p(r.volRate),
              ],
              color: r.color,
            })),
            {
              cells: [
                "Total",
                i(tot.start),
                i(tot.hires),
                i(tot.terms),
                i(tot.end),
                s(tot.end - tot.start),
                deck.kpis[3]?.value ?? "—",
              ],
              bold: true,
            },
          ],
        },
        {
          kind: "text",
          x: M,
          y: 1.75 + 0.48 * (rows.length + 2) + 0.15,
          w: W - 2 * M,
          h: 0.5,
          runs: [
            {
              text: "Voluntary turnover is annualized: voluntary exits ÷ average month-end headcount. Net change includes transfers between segments and record corrections.",
              size: 10,
              color: C.muted,
              italic: true,
            },
          ],
        },
      ],
    });
  }

  // 8 — appendix
  {
    const runs: Run[] = deck.definitions.flatMap(([k, v], idx) => [
      {
        text: k,
        size: 12,
        color: C.navy,
        bold: true,
        spaceBefore: idx ? 9 : 0,
      },
      { text: v, size: 11, color: C.ink, spaceBefore: 1 },
    ]);
    slides.push({
      els: [
        ...frame(deck, logo, 8, "Appendix: Definitions & Sources", filterLine),
        { kind: "text", x: M, y: 1.65, w: W - 2 * M, h: 5.2, runs },
      ],
    });
  }

  return slides;
}

// ---------------------------------------------------------------- overlays
// Totals, legends and reference lines are drawn as plain shapes on top of the
// chart by both renderers, positioned from the same plot geometry.

export function insetsOf(chart: ChartSpec) {
  if (chart.type === "stacked")
    return chart.legend ? PLOT.stackedLegend : PLOT.stacked;
  if (chart.type === "line") return PLOT.line;
  if (chart.type === "hbar") return PLOT.hbar;
  return { l: 0.1, r: 0.1, t: 0.1, b: 0.5 };
}

function legendEls(
  x: number,
  y: number,
  w: number,
  items: { name: string; color: string; dashed?: boolean }[],
): El[] {
  const size = 9;
  const widths = items.map((it) => 0.22 + it.name.length * 0.068 + 0.2);
  const total = widths.reduce((a, b) => a + b, 0);
  let cx = x + Math.max(0, (w - total) / 2);
  const out: El[] = [];
  items.forEach((it, i) => {
    if (it.dashed !== undefined)
      out.push({
        kind: "line",
        x1: cx,
        y1: y + 0.13,
        x2: cx + 0.18,
        y2: y + 0.13,
        color: it.color,
        width: 2,
        dash: it.dashed,
      });
    else
      out.push({
        kind: "rect",
        x: cx,
        y: y + 0.06,
        w: 0.14,
        h: 0.14,
        fill: it.color,
      });
    out.push({
      kind: "text",
      x: cx + 0.22,
      y,
      w: widths[i] - 0.22,
      h: 0.26,
      runs: [{ text: it.name, size, color: C.muted }],
      valign: "middle",
    });
    cx += widths[i];
  });
  return out;
}

export function chartOverlays(el: Extract<El, { kind: "chart" }>): El[] {
  const { chart } = el;
  const ins = insetsOf(chart);
  const pb = plotBox(el.x, el.y, el.w, el.h, ins);
  const out: El[] = [];
  if (chart.type === "stacked") {
    const n = chart.labels.length;
    const slot = pb.w / Math.max(n, 1);
    if (chart.totals) {
      chart.labels.forEach((_, i) => {
        const top =
          (chart.base?.[i] ?? 0) +
          chart.series.reduce((a, s) => a + (s.values[i] ?? 0), 0);
        const y = pb.y + pb.h * (1 - top / chart.max);
        out.push({
          kind: "text",
          x: pb.x + i * slot - 0.2,
          y: y - 0.27,
          w: slot + 0.4,
          h: 0.25,
          runs: [
            {
              text: chart.totals![i],
              size: n > 14 ? 7.5 : 10,
              color: C.ink,
              bold: true,
            },
          ],
          align: "center",
          valign: "bottom",
        });
      });
    }
    if (chart.legend)
      out.push(
        ...legendEls(
          el.x,
          el.y + el.h - 0.3,
          el.w,
          chart.series.map((s) => ({ name: s.name, color: s.color })),
        ),
      );
  } else if (chart.type === "line") {
    if (chart.threshold) {
      const t = chart.threshold;
      const y =
        pb.y + pb.h * (1 - (t.value - chart.min) / (chart.max - chart.min));
      out.push(
        {
          kind: "line",
          x1: pb.x,
          y1: y,
          x2: pb.x + pb.w,
          y2: y,
          color: t.color,
          width: 1.25,
          dash: true,
        },
        {
          kind: "text",
          x: pb.x + pb.w - 1.6,
          y: y - 0.26,
          w: 1.6,
          h: 0.24,
          runs: [{ text: t.label, size: 8.5, color: t.color, bold: true }],
          align: "right",
          valign: "bottom",
        },
      );
    }
    out.push(
      ...legendEls(
        el.x,
        el.y + el.h - 0.3,
        el.w,
        chart.series.map((s) => ({
          name: s.name,
          color: s.color,
          dashed: !!s.dashed,
        })),
      ),
    );
  } else if (chart.type === "donut") {
    const total = chart.values.reduce((a, b) => a + b, 0);
    const cy = pb.y + pb.h / 2;
    out.push(
      {
        kind: "text",
        x: pb.x,
        y: cy - 0.32,
        w: pb.w,
        h: 0.4,
        runs: [
          {
            text: total.toLocaleString("en-US"),
            size: 20,
            color: C.ink,
            bold: true,
          },
        ],
        align: "center",
        valign: "middle",
      },
      {
        kind: "text",
        x: pb.x,
        y: cy + 0.06,
        w: pb.w,
        h: 0.25,
        runs: [{ text: "employees", size: 9, color: C.muted }],
        align: "center",
        valign: "middle",
      },
    );
    out.push(
      ...legendEls(
        el.x,
        el.y + el.h - 0.32,
        el.w,
        chart.labels.map((name, i) => ({ name, color: chart.colors[i] })),
      ),
    );
  }
  return out;
}
