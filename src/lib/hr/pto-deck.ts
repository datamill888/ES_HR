// PTO deck content, built from the same functions as the PTO tab so the deck
// and the screen always show the same numbers. Pure, client-safe.

import type { DeckKpi } from "./deck";
import type { Model } from "./model";
import {
  PTO_GROUPS,
  buildPtoEmployees,
  ptoGroupOf,
  summarize,
  type PtoEmployee,
  type PtoPayload,
} from "./pto";
import { GROUP_BY_LABEL, GROUP_COLOR, GROUP_SHORT, formatDate } from "./shared";

export interface PtoDeck {
  title: string;
  year: number;
  asOf: string; // formatted ADP snapshot date
  headcountDate: string;
  filterLine: string;
  groupLabel: string;
  kpis: DeckKpi[];
  byGroup: {
    label: string;
    color: string;
    n: number;
    current: number;
    avgCurrent: number;
    used: number;
    avgUsed: number;
    atCap: number;
  }[];
  tiers: {
    label: string;
    days: string;
    yearly: string;
    cap: string;
    n: number;
    avgCurrent: number;
    atCap: number;
    nearCap: number;
  }[];
  otherTypes: {
    name: string;
    n: number;
    accrued: number;
    used: number;
    /** Null when the type has no real balance (negative totals). */
    current: number | null;
  }[];
  byHrm: {
    name: string;
    n: number;
    current: number;
    avgCurrent: number;
    used: number;
    atCap: number;
    none: number;
  }[];
  atCap: {
    name: string;
    id: string;
    group: string;
    title: string;
    supervisor: string;
    hrm: string;
    years: string;
    cap: string;
    current: string;
    status: string;
  }[];
  atCapTotal: number;
  noRecord: number;
  definitions: [string, string][];
}

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const one = (n: number) =>
  n.toLocaleString("en-US", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  });

export function buildPtoDeck(
  m: Model,
  pto: PtoPayload,
  opts: { filterLine: string },
): PtoDeck {
  const list = buildPtoEmployees(pto, m.roster, "PTO").filter((e) =>
    e.codes.some((c) => ptoGroupOf(c.code) === "PTO"),
  );
  const s = summarize(list);
  const none = list.filter((e) => Math.abs(e.used) < 0.05).length;

  const byGroup = m.segments
    .map((g) => {
      const rows = list.filter((e) => e.emp?.group === g);
      const n = rows.length;
      const current = rows.reduce((a, e) => a + e.current, 0);
      const used = rows.reduce((a, e) => a + e.used, 0);
      return {
        label: GROUP_SHORT[g],
        color: GROUP_COLOR[g],
        n,
        current,
        avgCurrent: n ? current / n : 0,
        used,
        avgUsed: n ? used / n : 0,
        atCap: rows.filter((e) => e.cap === "at" || e.cap === "over").length,
      };
    })
    .filter((r) => r.n > 0);

  const tierMap = new Map<
    string,
    PtoDeck["tiers"][number] & { order: number; sum: number }
  >();
  for (const e of list) {
    const t = e.tier;
    const key = t ? `${t.days}|${t.hours}` : "none";
    const r = tierMap.get(key) ?? {
      label: t
        ? t.to == null
          ? `${t.from}+ years`
          : `${t.from}–${t.to} years`
        : "Service unknown",
      days: t ? String(t.days) : "—",
      yearly: t ? int(t.days * 8) : "—",
      cap: t ? int(t.hours) : "—",
      n: 0,
      avgCurrent: 0,
      atCap: 0,
      nearCap: 0,
      order: t ? t.from : 999,
      sum: 0,
    };
    r.n++;
    r.sum += e.current;
    if (e.cap === "at" || e.cap === "over") r.atCap++;
    else if (e.cap === "near") r.nearCap++;
    tierMap.set(key, r);
  }
  const tiers = [...tierMap.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ order: _o, sum, ...r }) => ({
      ...r,
      avgCurrent: r.n ? sum / r.n : 0,
    }));

  const otherTypes = PTO_GROUPS.filter((g) => g !== "PTO")
    .map((g) => {
      // Only people with hours of this type (ADP lists every code for everyone).
      const rows = buildPtoEmployees(pto, m.roster, g).filter(
        (e) =>
          e.codes.some((c) => ptoGroupOf(c.code) === g) &&
          Math.abs(e.used) + Math.abs(e.accrued) + Math.abs(e.current) >= 0.05,
      );
      const t = summarize(rows);
      return {
        name: g,
        n: t.employees,
        accrued: t.accrued,
        used: t.used,
        // ADP holiday and bereavement "balances" run negative: not a bank.
        current: t.current < 0 ? null : t.current,
      };
    })
    .filter((r) => r.n > 0);

  const hrm = new Map<string, PtoDeck["byHrm"][number]>();
  for (const e of list) {
    const k = e.hrm ?? "(Not in EmployeeBasics)";
    const r = hrm.get(k) ?? {
      name: k,
      n: 0,
      current: 0,
      avgCurrent: 0,
      used: 0,
      atCap: 0,
      none: 0,
    };
    r.n++;
    r.current += e.current;
    r.used += e.used;
    if (e.cap === "at" || e.cap === "over") r.atCap++;
    if (Math.abs(e.used) < 0.05) r.none++;
    hrm.set(k, r);
  }
  const byHrm = [...hrm.values()]
    .map((r) => ({ ...r, avgCurrent: r.current / r.n }))
    .sort((a, b) => b.n - a.n);

  const capped = list
    .filter((e) => e.cap === "at" || e.cap === "over")
    .sort((a, b) => b.current - a.current || a.name.localeCompare(b.name));
  const near = list
    .filter((e) => e.cap === "near")
    .sort((a, b) => b.current - a.current);
  const atCapRows = (e: PtoEmployee) => ({
    name: e.name,
    id: e.id,
    group: e.emp ? GROUP_SHORT[e.emp.group] : "—",
    title: e.emp?.title ?? "",
    supervisor: e.supervisor ?? "—",
    hrm: e.hrm ?? "—",
    years: e.years == null ? "—" : String(e.years),
    cap: e.tier ? int(e.tier.hours) : "—",
    current: one(e.current),
    status:
      e.cap === "over" ? "Over cap" : e.cap === "at" ? "At cap" : "Near cap",
  });

  const withAny = new Set(pto.rows.map((r) => r.id));
  const noRecord = m.roster.filter((e) => !withAny.has(e.id)).length;

  return {
    title: "PTO Update",
    year: pto.year,
    asOf: formatDate(pto.asOf),
    headcountDate: formatDate(m.endDate),
    filterLine: opts.filterLine,
    groupLabel: GROUP_BY_LABEL[m.groupBy],
    kpis: [
      {
        label: "Employees with PTO",
        value: int(s.employees),
        sub: `of ${int(m.roster.length)} on headcount`,
        color: "#0078AE",
      },
      {
        label: "Current balance",
        value: `${int(s.current)} h`,
        sub: `avg ${one(s.avgCurrent ?? 0)} h per employee`,
        color: "#0078AE",
      },
      {
        label: `Used ${pto.year}`,
        value: `${int(s.used)} h`,
        sub: s.employees
          ? `avg ${one(s.used / s.employees)} h per employee`
          : "",
        color: "#ED7D31",
      },
      {
        label: `Accrued ${pto.year}`,
        value: `${int(s.accrued)} h`,
        sub: `beginning balance ${int(s.beginning)} h`,
        color: "#54B948",
      },
      {
        label: "At or over cap",
        value: int(s.atCap),
        sub: `${int(s.nearCap)} more within 10 h`,
        color: "#B4232C",
      },
      {
        label: "None used yet",
        value: int(none),
        sub: `${int(s.planned)} h planned (ADP)`,
        color: "#203864",
      },
    ],
    byGroup,
    tiers,
    otherTypes,
    byHrm,
    atCap: [...capped, ...near].map(atCapRows),
    atCapTotal: capped.length,
    noRecord,
    definitions: [
      [
        "Sources",
        `Catalog_HR PTO_Balances (ADP time-card balances as of ${formatDate(pto.asOf)}), PTO_ESNS_History (Penta ESNS PTO entries for ${pto.year}), PTO_Accrual_Schedule, and EmployeeBasics for supervisor and HR manager. People are those on the ${formatDate(m.endDate)} headcount within the deck's filters.`,
      ],
      [
        "PTO",
        "ADP code PTO; Penta vacation codes VACA, VACB, VAC1 and VAC2. Other time off (floating holiday, holiday, sick, bereavement, parental leave) is shown separately.",
      ],
      [
        "Balances",
        "ADP: beginning = prior year ending balance, used = taken to date, current = available balance, accrued = current − beginning + used. Penta: accrued = positive hours this year, used = hours taken, VACA/VACB beginning = all earlier years' hours, current = beginning + accrued − used.",
      ],
      [
        "Accrual cap",
        "PTO accrual schedule total including carryover by years of service: 0–4 years 240 h (15 days), 5–9 years 320 h (20 days), 10+ years 400 h (25 days). At cap = current equals or exceeds it; near cap = within 10 hours below it. Applies to ADP PTO and Penta VACA/VACB.",
      ],
      [
        "Coverage",
        `${int(noRecord)} people on the headcount in this view have no PTO record in either system, mostly union craft whose time off is not tracked there.`,
      ],
    ],
  };
}
