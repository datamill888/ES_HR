// PTO shared types and the per-employee model the PTO tab shows.

import type { GEmployee } from "./model";

export type PtoSource = "ADP" | "Penta";

/** One employee × accrual code (ADP) or PTO code (Penta), for the PTO year. */
export interface PtoRow {
  source: PtoSource;
  id: string;
  code: string;
  /** Null for Penta codes without a running balance (only VACA/VACB have one). */
  beginning: number | null;
  accrued: number;
  used: number;
  current: number;
  /** ADP only: approved time off after the snapshot. */
  planned: number;
  /** Whole years of benefit eligibility; null when unknown. */
  years: number | null;
}

export interface PtoPayload {
  /** ADP balance snapshot date (YYYY-MM-DD). */
  asOf: string | null;
  /** PTO year shown (the snapshot's year). */
  year: number;
  rows: PtoRow[];
  types: { source: PtoSource; code: string; name: string }[];
  /** PTO accrual schedule tiers, ascending by years. */
  schedule: { years: number; days: number; hours: number }[];
  /** Supervisor, HR manager and email by employee id (EmployeeBasics). */
  people: Record<
    string,
    { supervisor: string | null; hrm: string | null; email: string | null }
  >;
  source: "Catalog_HR" | "Penta_Paycode";
  loadedAt: string;
}

/** Types grouped across the two systems. */
export const PTO_GROUPS = [
  "PTO",
  "Floating holiday",
  "Holiday",
  "Sick",
  "Bereavement",
  "Parental leave",
  "Other",
] as const;
export type PtoGroup = (typeof PTO_GROUPS)[number];

const GROUP_OF: Record<string, PtoGroup> = {
  // ADP
  PTO: "PTO",
  PTH: "Other",
  FLT: "Floating holiday",
  H: "Holiday",
  SCK: "Sick",
  BER: "Bereavement",
  PLB: "Parental leave",
  PLN: "Parental leave",
  DP: "Other",
  // Penta
  VACA: "PTO",
  VACB: "PTO",
  VAC1: "PTO",
  VAC2: "PTO",
  FLHO: "Floating holiday",
  FLHD: "Floating holiday",
  HOLI: "Holiday",
  DHOL: "Holiday",
  SICK: "Sick",
  SKWA: "Sick",
};
export const ptoGroupOf = (code: string): PtoGroup => GROUP_OF[code] ?? "Other";

/**
 * Codes the accrual schedule applies to: ADP "PTO" and Penta vacation codes
 * VACA/VACB (HR PTO app rule). VAC1/VAC2 are PTO but carry no schedule.
 */
export const SCHEDULE_CODES = new Set(["PTO", "VACA", "VACB"]);

/** Within this many hours below the schedule total counts as "near cap". */
export const NEAR_CAP_HOURS = 10;

export type CapStatus = "over" | "at" | "near" | null;

export interface PtoEmployee {
  id: string;
  name: string;
  emp: GEmployee | null;
  sources: PtoSource[];
  years: number | null;
  tier: { days: number; hours: number; from: number; to: number | null } | null;
  /** Schedule days × 8. */
  yearlyHours: number | null;
  /** Hours by measure for the selected type group. */
  beginning: number;
  accrued: number;
  used: number;
  current: number;
  planned: number;
  cap: CapStatus;
  supervisor: string | null;
  hrm: string | null;
  email: string | null;
  /** Current hours per type group (all groups), for the detail. */
  byGroup: Partial<Record<PtoGroup, number>>;
  codes: PtoRow[];
}

export function tierOf(
  schedule: PtoPayload["schedule"],
  years: number | null,
): PtoEmployee["tier"] {
  if (years == null || !schedule.length) return null;
  let idx = -1;
  for (let i = 0; i < schedule.length; i++)
    if (years >= schedule[i].years) idx = i;
  if (idx < 0) return null;
  const s = schedule[idx];
  // Tier range: the run of rows with the same days/hours around idx.
  let lo = idx;
  while (
    lo > 0 &&
    schedule[lo - 1].days === s.days &&
    schedule[lo - 1].hours === s.hours
  )
    lo--;
  let hi = idx;
  while (
    hi < schedule.length - 1 &&
    schedule[hi + 1].days === s.days &&
    schedule[hi + 1].hours === s.hours
  )
    hi++;
  return {
    days: s.days,
    hours: s.hours,
    from: schedule[lo].years,
    to: hi === schedule.length - 1 ? null : schedule[hi].years,
  };
}

export function capStatus(current: number, total: number | null): CapStatus {
  if (total == null || total === 0) return null;
  const c = Math.round(current * 10);
  const t = Math.round(total * 10);
  if (c > t) return "over";
  if (c === t) return "at";
  if (c >= t - NEAR_CAP_HOURS * 10) return "near";
  return null;
}

const titleName = (s: string) =>
  s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

/**
 * One entry per employee on the in-scope roster that has PTO data, plus
 * (when `includeOffRoster`) people with PTO rows who are not on it.
 */
export function buildPtoEmployees(
  p: PtoPayload,
  roster: GEmployee[],
  group: PtoGroup,
  opts: { includeOffRoster?: boolean; offRosterNames?: Map<string, string> } = {},
): PtoEmployee[] {
  const byId = new Map<string, PtoRow[]>();
  for (const r of p.rows) {
    const list = byId.get(r.id);
    if (list) list.push(r);
    else byId.set(r.id, [r]);
  }
  const rosterById = new Map(roster.map((e) => [e.id, e]));
  const ids = opts.includeOffRoster
    ? new Set([...rosterById.keys(), ...byId.keys()])
    : new Set(rosterById.keys());

  const out: PtoEmployee[] = [];
  for (const id of ids) {
    const codes = byId.get(id);
    if (!codes?.length) continue;
    const emp = rosterById.get(id) ?? null;
    const inGroup = codes.filter((c) => ptoGroupOf(c.code) === group);
    const byGroup: PtoEmployee["byGroup"] = {};
    for (const c of codes) {
      const g = ptoGroupOf(c.code);
      byGroup[g] = (byGroup[g] ?? 0) + c.current;
    }
    const years =
      codes.find((c) => SCHEDULE_CODES.has(c.code) && c.years != null)
        ?.years ??
      codes.find((c) => c.years != null)?.years ??
      null;
    const hasSchedule = codes.some((c) => SCHEDULE_CODES.has(c.code));
    const tier = hasSchedule ? tierOf(p.schedule, years) : null;
    const sum = (k: "accrued" | "used" | "current" | "planned") =>
      inGroup.reduce((a, c) => a + c[k], 0);
    const current = sum("current");
    const person = p.people[id];
    out.push({
      id,
      name: emp?.name ?? opts.offRosterNames?.get(id) ?? `#${id}`,
      emp,
      sources: [...new Set(codes.map((c) => c.source))],
      years,
      tier,
      yearlyHours: tier ? tier.days * 8 : null,
      beginning: inGroup.reduce((a, c) => a + (c.beginning ?? 0), 0),
      accrued: sum("accrued"),
      used: sum("used"),
      current,
      planned: sum("planned"),
      cap: group === "PTO" ? capStatus(current, tier?.hours ?? null) : null,
      supervisor: person?.supervisor ? titleName(person.supervisor) : null,
      hrm: person?.hrm ?? null,
      email: person?.email ?? null,
      byGroup,
      codes,
    });
  }
  return out;
}

export interface PtoSummary {
  employees: number;
  withBalance: number;
  beginning: number;
  accrued: number;
  used: number;
  current: number;
  planned: number;
  avgCurrent: number | null;
  atCap: number;
  nearCap: number;
}

export function summarize(list: PtoEmployee[]): PtoSummary {
  const s: PtoSummary = {
    employees: list.length,
    withBalance: 0,
    beginning: 0,
    accrued: 0,
    used: 0,
    current: 0,
    planned: 0,
    avgCurrent: null,
    atCap: 0,
    nearCap: 0,
  };
  for (const e of list) {
    s.beginning += e.beginning;
    s.accrued += e.accrued;
    s.used += e.used;
    s.current += e.current;
    s.planned += e.planned;
    if (Math.abs(e.current) >= 0.05) s.withBalance++;
    if (e.cap === "at" || e.cap === "over") s.atCap++;
    else if (e.cap === "near") s.nearCap++;
  }
  s.avgCurrent = list.length ? s.current / list.length : null;
  return s;
}
