// PTO deck layout: same page, frame and primitives as the board pack, so the
// PowerPoint and PDF renderers draw it unchanged.

import type { PtoDeck } from "@/lib/hr/pto-deck";

import {
  C,
  H,
  M,
  W,
  frame,
  kpiRow,
  sectionTitle,
  type El,
  type Run,
  type SlideSpec,
} from "./layout";

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const one = (n: number) =>
  n.toLocaleString("en-US", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  });

const note = (y: number, text: string): El => ({
  kind: "text",
  x: M,
  y,
  w: W - 2 * M,
  h: 0.45,
  runs: [{ text, size: 10, color: C.muted, italic: true }],
});

export function buildPtoSlides(d: PtoDeck, logo: string): SlideSpec[] {
  const slides: SlideSpec[] = [];
  const f = { asOf: d.asOf };
  const sub = `${d.year} PTO year · ${d.filterLine}`;
  let n = 1;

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
        runs: [{ text: "Paid Time Off Update", size: 40, color: C.blue }],
        font: "light",
        valign: "middle",
      },
      {
        kind: "text",
        x: M + 0.1,
        y: 4.05,
        w: 11,
        h: 0.5,
        runs: [{ text: `${d.year} PTO year`, size: 20, color: C.navy }],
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
            text: `ADP balances as of ${d.asOf} · Penta (ESNS) entries for ${d.year} · ${d.headcountDate} headcount · ${d.filterLine}`,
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

  // 2 — summary: KPIs, average balance by group, scorecard
  {
    n++;
    const rows = d.byGroup;
    const els: El[] = [
      ...frame(f, logo, n, "PTO at a Glance", sub),
      ...kpiRow(M, 1.6, W - 2 * M, d.kpis),
      sectionTitle(
        M,
        2.9,
        5.6,
        `Average current PTO per employee by ${d.groupLabel.toLowerCase()} (hours)`,
      ),
      sectionTitle(
        6.45,
        2.9,
        W - M - 6.45,
        `PTO by ${d.groupLabel.toLowerCase()}`,
      ),
    ];
    if (rows.length)
      els.push({
        kind: "chart",
        x: M,
        y: 3.3,
        w: 5.6,
        h: Math.min(3.4, 0.55 * rows.length + 0.4),
        chart: {
          type: "hbar",
          labels: rows.map((r) => r.label),
          values: rows.map((r) => Math.round(r.avgCurrent * 10) / 10),
          colors: rows.map((r) => r.color),
        },
      });
    const tot = rows.reduce(
      (a, r) => ({
        n: a.n + r.n,
        current: a.current + r.current,
        used: a.used + r.used,
        cap: a.cap + r.atCap,
      }),
      { n: 0, current: 0, used: 0, cap: 0 },
    );
    els.push({
      kind: "table",
      x: 6.45,
      y: 3.3,
      w: W - M - 6.45,
      colW: [0.25, 0.13, 0.17, 0.13, 0.17, 0.15],
      rowH: 0.36,
      header: [
        d.groupLabel,
        "People",
        "Current h",
        "Avg h",
        "Used h",
        "At cap",
      ],
      align: ["left", "right", "right", "right", "right", "right"],
      rows: [
        ...rows.map((r) => ({
          cells: [
            r.label,
            int(r.n),
            int(r.current),
            one(r.avgCurrent),
            int(r.used),
            int(r.atCap),
          ],
          color: r.color,
        })),
        {
          cells: [
            "Total",
            int(tot.n),
            int(tot.current),
            tot.n ? one(tot.current / tot.n) : "—",
            int(tot.used),
            int(tot.cap),
          ],
          bold: true,
        },
      ],
    });
    slides.push({ els });
  }

  // 3 — accrual tiers and other time off
  {
    n++;
    const els: El[] = [
      ...frame(f, logo, n, "Accrual Tiers & Other Time Off", sub),
      sectionTitle(
        M,
        1.6,
        W - 2 * M,
        "PTO by years-of-service tier (accrual schedule)",
      ),
      {
        kind: "table",
        x: M,
        y: 2.0,
        w: W - 2 * M,
        colW: [0.2, 0.11, 0.12, 0.15, 0.12, 0.12, 0.09, 0.09],
        rowH: 0.38,
        header: [
          "Service",
          "Days / yr",
          "Yearly h",
          "Cap incl. carryover",
          "Employees",
          "Avg current h",
          "At cap",
          "Near cap",
        ],
        align: [
          "left",
          "right",
          "right",
          "right",
          "right",
          "right",
          "right",
          "right",
        ],
        rows: d.tiers.map((t) => ({
          cells: [
            t.label,
            t.days,
            t.yearly,
            t.cap,
            int(t.n),
            one(t.avgCurrent),
            int(t.atCap),
            int(t.nearCap),
          ],
        })),
      },
    ];
    const y2 = 2.0 + 0.38 * (d.tiers.length + 1) + 0.45;
    els.push(sectionTitle(M, y2, W - 2 * M, `Other time off, ${d.year}`));
    if (d.otherTypes.length)
      els.push({
        kind: "table",
        x: M,
        y: y2 + 0.4,
        w: W - 2 * M,
        colW: [0.32, 0.17, 0.17, 0.17, 0.17],
        rowH: 0.36,
        header: ["Type", "Employees", "Accrued h", "Used h", "Current h"],
        align: ["left", "right", "right", "right", "right"],
        rows: d.otherTypes.map((t) => ({
          cells: [
            t.name,
            int(t.n),
            t.current == null ? "—" : int(t.accrued),
            int(t.used),
            t.current == null ? "Not tracked" : int(t.current),
          ],
        })),
      });
    els.push(
      note(
        y2 + 0.4 + 0.36 * (d.otherTypes.length + 1) + 0.1,
        "People with hours of each type this year. Holiday and bereavement are tracked as hours used, not as a balance, so no current balance is shown when ADP reports a negative one.",
      ),
    );
    slides.push({ els });
  }

  // 4 — by HR manager
  {
    n++;
    const top = d.byHrm.slice(0, 13);
    const rest = d.byHrm.length - top.length;
    slides.push({
      els: [
        ...frame(f, logo, n, "PTO by HR Manager", sub),
        {
          kind: "table",
          x: M,
          y: 1.6,
          w: W - 2 * M,
          colW: [0.3, 0.12, 0.13, 0.12, 0.13, 0.1, 0.1],
          rowH: 0.36,
          header: [
            "HR manager",
            "Employees",
            "Current h",
            "Avg current",
            "Used h",
            "At cap",
            "None used",
          ],
          align: ["left", "right", "right", "right", "right", "right", "right"],
          rows: top.map((r) => ({
            cells: [
              r.name,
              int(r.n),
              int(r.current),
              one(r.avgCurrent),
              int(r.used),
              int(r.atCap),
              int(r.none),
            ],
          })),
        },
        note(
          1.6 + 0.36 * (top.length + 1) + 0.12,
          `HR manager from Catalog_HR EmployeeBasics.${rest > 0 ? ` ${rest} more not shown (largest by employees first); the full list is in the app.` : ""}`,
        ),
      ],
    });
  }

  // 5 — at or near cap (one or more slides)
  {
    const per = 13;
    const pages = Math.max(1, Math.ceil(d.atCap.length / per));
    const shownPages = Math.min(pages, 3);
    for (let p = 0; p < shownPages; p++) {
      n++;
      const rows = d.atCap.slice(p * per, (p + 1) * per);
      const els: El[] = [
        ...frame(
          f,
          logo,
          n,
          shownPages > 1
            ? `Employees At or Near Cap (${p + 1}/${shownPages})`
            : "Employees At or Near Cap",
          `${int(d.atCapTotal)} at or over the accrual cap, ${int(d.atCap.length - d.atCapTotal)} within 10 hours · ${sub}`,
        ),
      ];
      if (rows.length)
        els.push({
          kind: "table",
          x: M,
          y: 1.6,
          w: W - 2 * M,
          colW: [0.17, 0.08, 0.17, 0.16, 0.14, 0.06, 0.07, 0.07, 0.08],
          rowH: 0.36,
          header: [
            "Employee",
            d.groupLabel === "Business unit" ? "Unit" : d.groupLabel,
            "Job title",
            "Supervisor",
            "HR manager",
            "Yrs",
            "Cap h",
            "Current",
            "Status",
          ],
          align: [
            "left",
            "left",
            "left",
            "left",
            "left",
            "right",
            "right",
            "right",
            "left",
          ],
          rows: rows.map((r) => ({
            cells: [
              r.name,
              r.group,
              r.title,
              r.supervisor,
              r.hrm,
              r.years,
              r.cap,
              r.current,
              r.status,
            ],
            color: r.status === "Near cap" ? undefined : C.red,
          })),
        });
      else
        els.push(
          note(
            1.7,
            "No employees in this view are at or near their PTO accrual cap.",
          ),
        );
      if (p === shownPages - 1 && pages > shownPages)
        els.push(
          note(
            1.6 + 0.36 * (per + 1) + 0.1,
            `${int(d.atCap.length - shownPages * per)} more near cap not shown; the full list is on the app's PTO tab.`,
          ),
        );
      slides.push({ els });
    }
  }

  // 6 — definitions
  {
    n++;
    const runs: Run[] = d.definitions.flatMap(([k, v], idx) => [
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
        ...frame(f, logo, n, "Appendix: PTO Definitions & Sources", sub),
        { kind: "text", x: M, y: 1.65, w: W - 2 * M, h: 5.2, runs },
      ],
    });
  }

  return slides;
}
