import {
  AGE_BANDS,
  CATEGORIES,
  DIVISIONS,
  SEGMENTS,
  TENURE_BANDS,
  ageBand,
  classCodeName,
  tenureBand,
  yearsBetween,
  type Category,
  type ClassGroup,
  type Division,
  type GroupBy,
  type HcBasis,
  type GroupKey,
  type EmployeeRow,
  type HireRow,
  type HrPayload,
  type Segment,
  type TermRow,
} from "./shared";

export type Scope = "core" | "all";

export interface Filters {
  segments: Segment[]; // empty = all
  scope: Scope;
  year: number;
  divisions?: Division[]; // empty = all
  classes?: ClassGroup[]; // empty = all
  /** Raw employee class codes (C1, S1, FR, "Employee - US"…); empty = all. */
  classCodes?: string[];
  /** Employment types ("US - Regular Full-Time"…); empty = all. */
  types?: string[];
  /** Past snapshots as recorded (default) or with later terminations applied. */
  basis?: HcBasis;
  /** How charts and tables group: business-unit segment (default) or division. */
  groupBy?: GroupBy;
}

/** Model rows carry the key they are grouped under for the current view. */
export type GEmployee = EmployeeRow & { group: GroupKey };
export type GHire = HireRow & { group: GroupKey };
export type GTerm = TermRow & { group: GroupKey };

const ALL_SEGMENTS: Segment[] = [...SEGMENTS, "Other"];
const EARLY_EXIT_DAYS = 90;

export interface Counted {
  name: string;
  value: number;
}

export interface BridgeRow {
  segment: GroupKey;
  start: number;
  terms: number;
  hires: number;
  other: number;
  end: number;
}

/** The fields every row carries that the filters test. */
export interface ScopeKeys {
  segment: Segment;
  core: boolean;
  division: Division;
  classGroup: ClassGroup;
  classCode: string;
  employmentType: string;
  /** Headcount rows only: terminated on or before the snapshot (entered later). */
  termed?: boolean;
  termedOn?: string;
}

export interface Model {
  basis: HcBasis;
  /** True when a row passes the current filters. */
  inScope: (r: ScopeKeys) => boolean;
  /** The chart group a row falls in for the current view. */
  groupOf: (r: { segment: Segment; division: Division }) => GroupKey;
  asOf: string | null;
  year: number;
  periodStart: string;
  periodEnd: string;
  startDate: string | null;
  endDate: string | null;
  monthsElapsed: number;
  years: number[];
  /** Group keys shown, in order (segments or divisions, per groupBy). */
  segments: GroupKey[];
  groupBy: GroupBy;
  /** Business-unit segments selected by the segment filter. */
  buSegments: Segment[];
  kpi: {
    headcount: number;
    startHeadcount: number;
    hires: number;
    terms: number;
    voluntary: number;
    involuntary: number;
    retirement: number;
    netChange: number;
    volTurnover: number | null; // annualized %
    totalTurnover: number | null; // annualized %
    avgTenure: number | null;
    medianTenure: number | null;
    retirementEligible: number; // share 55+
    age60plus: number;
    earlyExitRate: number | null;
    firstYearAttrition: number | null; // hires in period who already left
    hireRetained: number;
    hireLeft: number;
    craftHeadcount: number;
    allHeadcount: number;
  };
  bridge: BridgeRow[];
  turnoverByYear: {
    year: string;
    voluntary: number | null;
    total: number | null;
    avgHc: number;
    partial: boolean;
  }[];
  monthly: {
    month: string;
    hires: number;
    terms: number;
    net: number;
    Voluntary: number;
    Involuntary: number;
    Retirement: number;
    Other: number;
  }[];
  hcTrend: ({ date: string } & Partial<Record<GroupKey, number>> & {
      total: number;
    })[];
  hcBySegment: {
    segment: GroupKey;
    hc: number;
    start: number;
    hires: number;
    terms: number;
    vol: number;
    volRate: number | null;
  }[];
  roster: GEmployee[];
  hires: GHire[];
  terms: GTerm[];
  breakdown: {
    department: Counted[];
    location: Counted[];
    employeeClass: Counted[];
    division: Counted[];
    classGroup: Counted[];
    employmentType: Counted[];
    country: Counted[];
    tenure: Counted[];
    age: Counted[];
    hireDept: Counted[];
    hireLocation: Counted[];
    hireTitle: Counted[];
    termReason: (Counted & { category: Category })[];
    termTenure: (Counted & Record<Category, number>)[];
    termSegment: ({ segment: GroupKey } & Record<Category, number> & {
        total: number;
      })[];
  };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

function countBy<T>(
  rows: T[],
  key: (r: T) => string | null | undefined,
  limit?: number,
): Counted[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  const out = [...m]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  return limit ? out.slice(0, limit) : out;
}

function ordered(counts: Counted[], order: readonly string[]): Counted[] {
  const m = new Map(counts.map((c) => [c.name, c.value]));
  return order.map((name) => ({ name, value: m.get(name) ?? 0 }));
}

/** Last snapshot date per month (snapshots are daily in places, sparse in others). */
function monthEndDates(dates: string[]): string[] {
  const byMonth = new Map<string, string>();
  for (const d of dates) {
    const m = d.slice(0, 7);
    const cur = byMonth.get(m);
    if (!cur || d > cur) byMonth.set(m, d);
  }
  return [...byMonth.values()].sort();
}

/**
 * The payload as it stood on `date`: snapshots, hires and exits after it are
 * dropped and the roster is the one from the last snapshot on or before it.
 */
export function asOfPayload(
  p: HrPayload,
  date: string,
  roster: EmployeeRow[],
): HrPayload {
  return {
    ...p,
    asOf: date,
    snapshots: p.snapshots.filter((s) => s.date <= date),
    hires: p.hires.filter((h) => h.hireDate <= date),
    terms: p.terms.filter((t) => t.terminationDate <= date),
    roster,
  };
}

/** Last snapshot date on or before `date`. */
export function snapshotOnOrBefore(p: HrPayload, date: string): string | null {
  let best: string | null = null;
  for (const s of p.snapshots)
    if (s.date <= date && (!best || s.date > best)) best = s.date;
  return best;
}

export function availableYears(p: HrPayload): number[] {
  const ys = new Set<number>();
  for (const t of p.terms) ys.add(Number(t.terminationDate.slice(0, 4)));
  for (const h of p.hires) ys.add(Number(h.hireDate.slice(0, 4)));
  for (const s of p.snapshots) ys.add(Number(s.date.slice(0, 4)));
  const asOfYear = p.asOf
    ? Number(p.asOf.slice(0, 4))
    : new Date().getUTCFullYear();
  return [...ys]
    .filter((y) => y >= 2025 && y <= asOfYear)
    .sort((a, b) => b - a);
}

export function buildModel(p: HrPayload, f: Filters): Model {
  const segSet = new Set<Segment>(
    f.segments.length ? f.segments : ALL_SEGMENTS,
  );
  const divSet = f.divisions?.length ? new Set(f.divisions) : null;
  const clsSet = f.classes?.length ? new Set(f.classes) : null;
  const codeSet = f.classCodes?.length ? new Set(f.classCodes) : null;
  const typeSet = f.types?.length ? new Set(f.types) : null;
  const restated = f.basis === "restated";
  const inScope = (r: ScopeKeys) =>
    segSet.has(r.segment) &&
    (f.scope === "all" || r.core) &&
    (!divSet || divSet.has(r.division)) &&
    (!clsSet || clsSet.has(r.classGroup)) &&
    (!codeSet || codeSet.has(r.classCode)) &&
    (!typeSet || typeSet.has(r.employmentType)) &&
    (!restated || !(r.termed || r.termedOn));
  const groupBy: GroupBy = f.groupBy ?? "segment";
  const keyOf = (r: { segment: Segment; division: Division }): GroupKey =>
    groupBy === "division" ? r.division : r.segment;
  const withGroup = <T extends { segment: Segment; division: Division }>(
    r: T,
  ) => ({ ...r, group: keyOf(r) });

  const asOf = p.asOf;
  const asOfYear = asOf ? Number(asOf.slice(0, 4)) : f.year;
  const periodStart = `${f.year}-01-01`;
  const periodEnd = f.year >= asOfYear && asOf ? asOf : `${f.year}-12-31`;
  const monthsElapsed =
    f.year >= asOfYear && asOf
      ? Math.max(
          0.5,
          ((Date.parse(asOf) - Date.parse(periodStart)) / 86_400_000 + 1) /
            30.4375,
        )
      : 12;

  // ---------------------------------------------------------------- headcount
  const snaps = p.snapshots.filter(inScope).map(withGroup);
  const dates = [...new Set(p.snapshots.map((s) => s.date))].sort();
  const hcAt = (date: string | null) => {
    const by = new Map<GroupKey, number>();
    if (!date) return by;
    for (const s of snaps)
      if (s.date === date) by.set(s.group, (by.get(s.group) ?? 0) + s.hc);
    return by;
  };
  const sum = (m: Map<GroupKey, number>) =>
    [...m.values()].reduce((a, b) => a + b, 0);

  // Opening headcount: last snapshot before the year starts, else the first in it.
  const startDate =
    [...dates].reverse().find((d) => d < periodStart) ??
    dates.find((d) => d >= periodStart && d <= periodEnd) ??
    null;
  const endDate = [...dates].reverse().find((d) => d <= periodEnd) ?? null;
  const startBy = hcAt(startDate);
  const endBy = hcAt(endDate);

  // ---------------------------------------------------------------- flows
  const inPeriod = (d: string) => d >= periodStart && d <= periodEnd;
  const hires: GHire[] = p.hires
    .filter((h) => inScope(h) && inPeriod(h.hireDate))
    .map(withGroup);
  const terms: GTerm[] = p.terms
    .filter((t) => inScope(t) && inPeriod(t.terminationDate))
    .map(withGroup);
  const byCat = (cat: Category) =>
    terms.filter((t) => t.category === cat).length;

  const buSegments = (
    f.segments.length ? f.segments : [...SEGMENTS]
  ) as Segment[];
  const segmentsShown: GroupKey[] =
    groupBy === "division"
      ? (f.divisions?.length ? f.divisions : [...DIVISIONS]).filter(
          (d) =>
            d !== "Unassigned" ||
            snaps.some((x) => x.group === d) ||
            hires.some((x) => x.group === d) ||
            terms.some((x) => x.group === d),
        )
      : buSegments;

  const bridge: BridgeRow[] = segmentsShown.map((segment) => {
    const start = startBy.get(segment) ?? 0;
    const end = endBy.get(segment) ?? 0;
    const h = hires.filter((x) => x.group === segment).length;
    const t = terms.filter((x) => x.group === segment).length;
    return {
      segment,
      start,
      terms: t,
      hires: h,
      other: end - start - h + t,
      end,
    };
  });

  // Average headcount over a year: mean of month-end snapshots in that year.
  const avgHcForYear = (y: number) => {
    const me = monthEndDates(dates.filter((d) => d.startsWith(`${y}-`)));
    const prior = [...dates].reverse().find((d) => d < `${y}-01-01`);
    const pts = (prior ? [prior, ...me] : me).filter(
      (d) => d <= (y >= asOfYear && asOf ? asOf : `${y}-12-31`),
    );
    if (!pts.length) return 0;
    return pts.reduce((a, d) => a + sum(hcAt(d)), 0) / pts.length;
  };

  const years = availableYears(p);
  const turnoverByYear = [...years].sort().map((y) => {
    const ps = `${y}-01-01`;
    const pe = y >= asOfYear && asOf ? asOf : `${y}-12-31`;
    const months =
      y >= asOfYear && asOf
        ? Math.max(
            0.5,
            ((Date.parse(pe) - Date.parse(ps)) / 86_400_000 + 1) / 30.4375,
          )
        : 12;
    const t = p.terms.filter(
      (x) => inScope(x) && x.terminationDate >= ps && x.terminationDate <= pe,
    );
    const avgHc = avgHcForYear(y);
    const ann = 12 / months;
    return {
      year: y >= asOfYear ? `${y} YTD` : String(y),
      voluntary: avgHc
        ? (t.filter((x) => x.category === "Voluntary").length / avgHc) *
          ann *
          100
        : null,
      total: avgHc ? (t.length / avgHc) * ann * 100 : null,
      avgHc,
      partial: y >= asOfYear,
    };
  });

  const avgHc = avgHcForYear(f.year);
  const ann = 12 / monthsElapsed;
  const voluntary = byCat("Voluntary");

  // ---------------------------------------------------------------- roster
  const roster: GEmployee[] = p.roster.filter(inScope).map(withGroup);
  const tenures = roster
    .map((r) => yearsBetween(r.hireDate, asOf ?? ""))
    .filter((v): v is number => v != null)
    .sort((a, b) => a - b);
  const ages = roster
    .map((r) => r.age)
    .filter((a): a is number => a != null && a > 14 && a < 100);

  // ---------------------------------------------------------------- retention
  const leftById = new Map<string, string>();
  for (const t of p.terms) {
    if (!t.id) continue;
    const prev = leftById.get(t.id);
    if (!prev || t.terminationDate > prev)
      leftById.set(t.id, t.terminationDate);
  }
  let hireLeft = 0;
  for (const h of hires) {
    const left = h.id ? leftById.get(h.id) : undefined;
    if (left && left >= h.hireDate) hireLeft++;
  }

  const earlyExits = terms.filter((t) => {
    const y = yearsBetween(t.hireDate, t.terminationDate);
    return y != null && y * 365.25 <= EARLY_EXIT_DAYS;
  }).length;

  // ---------------------------------------------------------------- monthly
  const monthMap = new Map<string, Model["monthly"][number]>();
  for (let m = 0; m < 12; m++) {
    const key = `${f.year}-${String(m + 1).padStart(2, "0")}`;
    if (`${key}-01` > periodEnd) break;
    monthMap.set(key, {
      month: key,
      hires: 0,
      terms: 0,
      net: 0,
      Voluntary: 0,
      Involuntary: 0,
      Retirement: 0,
      Other: 0,
    });
  }
  for (const h of hires) {
    const m = monthMap.get(h.hireDate.slice(0, 7));
    if (m) m.hires++;
  }
  for (const t of terms) {
    const m = monthMap.get(t.terminationDate.slice(0, 7));
    if (m) {
      m.terms++;
      m[t.category]++;
    }
  }
  for (const m of monthMap.values()) m.net = m.hires - m.terms;

  // ---------------------------------------------------------------- trend
  const trendDates = monthEndDates(dates);
  const hcTrend = trendDates.map((date) => {
    const by = hcAt(date);
    const point: Model["hcTrend"][number] = { date, total: sum(by) };
    for (const s of segmentsShown) point[s] = by.get(s) ?? 0;
    return point;
  });

  const hcBySegment = segmentsShown.map((segment) => {
    const b = bridge.find((x) => x.segment === segment)!;
    const vol = terms.filter(
      (t) => t.group === segment && t.category === "Voluntary",
    ).length;
    const segAvg = (b.start + b.end) / 2;
    return {
      segment,
      hc: b.end,
      start: b.start,
      hires: b.hires,
      terms: b.terms,
      vol,
      volRate: segAvg ? (vol / segAvg) * ann * 100 : null,
    };
  });

  // ---------------------------------------------------------------- breakdowns
  const termReason = countBy(terms, (t) => t.reason, 14).map((c) => ({
    ...c,
    category:
      terms.find((t) => t.reason === c.name)?.category ?? ("Other" as Category),
  }));
  const termTenure = TENURE_BANDS.map((band) => {
    const row = {
      name: band,
      value: 0,
      Voluntary: 0,
      Involuntary: 0,
      Retirement: 0,
      Other: 0,
    };
    for (const t of terms) {
      if (tenureBand(yearsBetween(t.hireDate, t.terminationDate)) !== band)
        continue;
      row.value++;
      row[t.category]++;
    }
    return row;
  });
  const termSegment = segmentsShown.map((segment) => {
    const row = {
      segment,
      total: 0,
      Voluntary: 0,
      Involuntary: 0,
      Retirement: 0,
      Other: 0,
    };
    for (const t of terms) {
      if (t.group !== segment) continue;
      row.total++;
      row[t.category]++;
    }
    return row;
  });

  const allNow = p.snapshots.filter(
    (s) =>
      s.date === endDate && segSet.has(s.segment) && (!restated || !s.termed),
  );
  const allHeadcount = allNow.reduce((a, s) => a + s.hc, 0);
  const coreHeadcount = allNow
    .filter((s) => s.core)
    .reduce((a, s) => a + s.hc, 0);

  return {
    basis: restated ? "restated" : "recorded",
    inScope,
    groupOf: keyOf,
    asOf,
    year: f.year,
    periodStart,
    periodEnd,
    startDate,
    endDate,
    monthsElapsed,
    years,
    segments: segmentsShown,
    groupBy,
    buSegments,
    kpi: {
      headcount: sum(endBy),
      startHeadcount: sum(startBy),
      hires: hires.length,
      terms: terms.length,
      voluntary,
      involuntary: byCat("Involuntary"),
      retirement: byCat("Retirement"),
      netChange: sum(endBy) - sum(startBy),
      volTurnover: avgHc ? (voluntary / avgHc) * ann * 100 : null,
      totalTurnover: avgHc ? (terms.length / avgHc) * ann * 100 : null,
      avgTenure: tenures.length
        ? tenures.reduce((a, b) => a + b, 0) / tenures.length
        : null,
      medianTenure: tenures.length
        ? tenures[Math.floor(tenures.length / 2)]
        : null,
      retirementEligible: ages.length
        ? ages.filter((a) => a >= 55).length / ages.length
        : 0,
      age60plus: ages.length
        ? ages.filter((a) => a >= 60).length / ages.length
        : 0,
      earlyExitRate: terms.length ? earlyExits / terms.length : null,
      firstYearAttrition: hires.length ? hireLeft / hires.length : null,
      hireRetained: hires.length - hireLeft,
      hireLeft,
      craftHeadcount: allHeadcount - coreHeadcount,
      allHeadcount,
    },
    bridge,
    turnoverByYear,
    monthly: [...monthMap.values()],
    hcTrend,
    hcBySegment,
    roster,
    hires,
    terms,
    breakdown: {
      department: countBy(roster, (r) => r.department, 12),
      location: countBy(roster, (r) => r.location, 12),
      employeeClass: countBy(roster, (r) => classCodeName(r.classCode)),
      division: countBy(roster, (r) => r.division),
      classGroup: countBy(roster, (r) => r.classGroup),
      employmentType: countBy(roster, (r) => r.employmentType),
      country: countBy(roster, (r) => r.country),
      tenure: ordered(
        countBy(roster, (r) =>
          tenureBand(yearsBetween(r.hireDate, asOf ?? "")),
        ),
        TENURE_BANDS,
      ),
      age: ordered(
        countBy(roster, (r) => ageBand(r.age)),
        AGE_BANDS,
      ),
      hireDept: countBy(hires, (h) => h.department, 10),
      hireLocation: countBy(hires, (h) => h.location, 10),
      hireTitle: countBy(hires, (h) => h.title, 10),
      termReason,
      termTenure,
      termSegment,
    },
  };
}

export const CATEGORY_LIST = CATEGORIES;
export { iso };
