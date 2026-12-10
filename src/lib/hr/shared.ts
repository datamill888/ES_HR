// Client-safe definitions shared by the server loader and the dashboard UI.
// Every figure in the HR Command Center reads Catalog_HR only:
//   Catalog_HR.Headcount        – daily/periodic employee snapshots
//   Catalog_HR.NewHireCombined  – hire records
//   Catalog_HR.Termination      – termination records
//   Catalog_HR.NewHireTrending  – historical hires by year and group

/** Board reporting segments, in the order and colors used in board decks. */
export const SEGMENTS = ["WM", "D&D", "FSI", "ESNS", "Corporate"] as const;
export type Segment = (typeof SEGMENTS)[number] | "Other";

export const SEGMENT_LABEL: Record<Segment, string> = {
  WM: "Waste Management",
  "D&D": "Decommissioning (D&D)",
  FSI: "Federal Services / Intl",
  ESNS: "ESNS",
  Corporate: "Corporate",
  Other: "Unassigned",
};

export const SEGMENT_SHORT: Record<Segment, string> = {
  WM: "WM",
  "D&D": "D&D",
  FSI: "Fed Svcs / Intl",
  ESNS: "ESNS",
  Corporate: "Corporate",
  Other: "Unassigned",
};

/** Matches the board deck's colors so the charts read the same way. */
export const SEGMENT_COLOR: Record<Segment, string> = {
  WM: "#4472C4",
  "D&D": "#203864",
  FSI: "#ED7D31",
  ESNS: "#7030A0",
  Corporate: "#70AD47",
  Other: "#A5ADB4",
};

/**
 * Business units roll up to board segments. The three views spell business
 * units differently (e.g. "WASTE MGMT" vs "Waste Management", numeric ESNS
 * units vs "ESNS"), so all spellings are mapped here, in one place.
 */
export const BU_TO_SEGMENT: Record<string, Segment> = {
  "WASTE MGMT": "WM",
  "WASTE MANAGEMENT": "WM",
  CANADA: "WM",
  "D&D": "D&D",
  DECOMMISSIONING: "D&D",
  "FEDERAL SVS": "FSI",
  FEDERAL: "FSI",
  INTL: "FSI",
  "NUCLEAR SVS": "FSI",
  "NUCLEAR SERVICES": "FSI",
  ESNS: "ESNS",
  "20000": "ESNS",
  "21000": "ESNS",
  "23000": "ESNS",
  "24000": "ESNS",
  "27000": "ESNS",
  "28000": "ESNS",
  CORPORATE: "Corporate",
};

export function segmentOf(bu: string | null | undefined): Segment {
  return BU_TO_SEGMENT[(bu ?? "").trim().toUpperCase()] ?? "Other";
}

// ---------------------------------------------------------------- views

/** New HR division (Headcount.NewHRDivision, NewHireCombined.NewDivsion, Termination.NewDivision). */
export const DIVISIONS = ["PSS", "RMS", "Corporate", "Unassigned"] as const;
export type Division = (typeof DIVISIONS)[number];
export function divisionOf(v: string | null | undefined): Division {
  const k = (v ?? "").trim().toUpperCase();
  if (k === "PSS") return "PSS";
  if (k === "RMS") return "RMS";
  if (k === "CORPORATE" || k === "CORP") return "Corporate";
  return "Unassigned";
}

/**
 * Employee class groups. Headcount carries labels ("C1-Craft-Union",
 * "Employee - US"); hires and exits carry codes ("C1", "FR"); both map here.
 */
export const CLASS_GROUPS = [
  "Craft - union",
  "Craft - non-union",
  "Craft - temp",
  "Staff - non-union",
  "Staff - union",
  "Staff - temp",
  "Employee",
  "Driver",
  "Unassigned",
] as const;
export type ClassGroup = (typeof CLASS_GROUPS)[number];
const CLASS_CODE_GROUP: Record<string, ClassGroup> = {
  C1: "Craft - union",
  UN: "Craft - union",
  C2: "Craft - non-union",
  C4: "Craft - non-union",
  C3: "Craft - temp",
  S1: "Staff - non-union",
  S1A: "Staff - non-union",
  S2: "Staff - union",
  S3: "Staff - temp",
  D: "Driver",
};
export function classGroupOf(v: string | null | undefined): ClassGroup {
  const raw = (v ?? "").trim().toUpperCase();
  if (!raw || raw === "NULL") return "Unassigned";
  if (raw.startsWith("DRIVER")) return "Driver";
  if (raw.startsWith("EMPLOYEE")) return "Employee";
  const code = raw.split(/[-\s]/)[0];
  return CLASS_CODE_GROUP[code] ?? "Employee";
}

/**
 * The employee class as the Terminations app filters it: the raw code.
 * Headcount labels "C1-Craft-Union" / "S1A-Staff-NonUnion with Alumni" reduce
 * to their code ("C1", "S1A") so one value filters headcount, hires and exits;
 * labels without a code ("Employee - US", "Driver - Canada") stay as they are.
 */
export function classCodeOf(v: string | null | undefined): string {
  const raw = (v ?? "").trim();
  if (!raw || raw.toUpperCase() === "NULL") return BLANK_CLASS;
  const m = /^([A-Za-z0-9]{1,4})-\S/.exec(raw);
  return m ? m[1].toUpperCase() : raw;
}
export const BLANK_CLASS = "(Blank)";

/** Employment type when the person has none in Headcount. */
export const NO_TYPE = "(Not in headcount)";
export const typeOf = (v: string | null | undefined) =>
  (v ?? "").trim() || NO_TYPE;

/** Descriptions for class codes, from Headcount's own class labels. */
export const CLASS_CODE_LABEL: Record<string, string> = {
  C1: "Craft – Union",
  C2: "Craft – Non-union",
  C3: "Craft – Temp",
  C4: "Craft – Benefit eligible",
  S1: "Staff – Non-union",
  S1A: "Staff – Non-union with alumni",
  S2: "Staff – Union",
  S2A: "Staff – Union with alumni",
  S3: "Staff – Temp",
};
export const classCodeName = (code: string) =>
  CLASS_CODE_LABEL[code] ? `${code} · ${CLASS_CODE_LABEL[code]}` : code;

// ---------------------------------------------------------------- grouping

/** Charts can group by business-unit segment or by new HR division. */
export type GroupBy = "segment" | "division";
export type GroupKey = Segment | Division;

/**
 * Which headcount a past snapshot shows: as SuccessFactors recorded it that
 * day (default; matches the weekly reports), or with termination dates
 * entered later applied.
 */
export const HC_BASES = ["recorded", "restated"] as const;
export type HcBasis = (typeof HC_BASES)[number];

export const GROUP_BY_LABEL: Record<GroupBy, string> = {
  segment: "Business unit",
  division: "Division",
};

const DIVISION_LABEL: Record<Division, string> = {
  PSS: "PSS",
  RMS: "RMS",
  Corporate: "Corporate",
  Unassigned: "Unassigned",
};
const DIVISION_COLOR: Record<Division, string> = {
  PSS: "#0078AE",
  RMS: "#ED7D31",
  Corporate: "#70AD47",
  Unassigned: "#A5ADB4",
};

export const GROUP_LABEL: Record<GroupKey, string> = {
  ...SEGMENT_LABEL,
  ...DIVISION_LABEL,
};
export const GROUP_SHORT: Record<GroupKey, string> = {
  ...SEGMENT_SHORT,
  ...DIVISION_LABEL,
};
export const GROUP_COLOR: Record<GroupKey, string> = {
  ...SEGMENT_COLOR,
  ...DIVISION_COLOR,
};

export const CATEGORIES = [
  "Voluntary",
  "Involuntary",
  "Retirement",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** What a termination reason can be mapped to; "Excluded" = not a real exit. */
export const REASON_CATEGORIES = [...CATEGORIES, "Excluded"] as const;
export type ReasonCategory = (typeof REASON_CATEGORIES)[number];
/** Reason code → category, as set by users (overrides the built-in rule). */
export type ReasonMap = Record<string, ReasonCategory>;

/** Built-in category of a termination reason code. */
export function defaultReasonCategory(code: string): ReasonCategory {
  return isDataCorrection(code) ? "Excluded" : categorize(code);
}

/**
 * Applies the user-defined reason categories: re-categorizes each exit and
 * drops the ones mapped to "Excluded". Without overrides, rows keep the
 * built-in category and data corrections are dropped.
 */
export function applyReasonMap(terms: TermRow[], map: ReasonMap): TermRow[] {
  const out: TermRow[] = [];
  for (const t of terms) {
    const cat = map[t.reasonCode] ?? (t.excluded ? "Excluded" : t.category);
    if (cat === "Excluded") continue;
    out.push(
      cat === t.category && !t.excluded
        ? t
        : { ...t, category: cat, excluded: false },
    );
  }
  return dedupeExits(out);
}

/** Exit records for one person this many days apart or closer count once. */
export const DUPLICATE_EXIT_DAYS = 5;

/**
 * The termination feed sometimes holds two records for one exit (e.g.
 * "Voluntary Advancement" and code "98" a day apart). Records for the same
 * employee within 5 days of each other count as one exit: the one with a
 * specific category (not Other) is kept, else the earliest.
 */
export function dedupeExits(terms: TermRow[]): TermRow[] {
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  const byId = new Map<string, TermRow[]>();
  const out: TermRow[] = [];
  for (const t of terms) {
    if (!t.id) {
      out.push(t);
      continue;
    }
    const list = byId.get(t.id) ?? [];
    list.push(t);
    byId.set(t.id, list);
  }
  for (const list of byId.values()) {
    if (list.length === 1) {
      out.push(list[0]);
      continue;
    }
    list.sort((x, y) => x.terminationDate.localeCompare(y.terminationDate));
    let cluster: TermRow[] = [];
    const flush = () => {
      if (!cluster.length) return;
      out.push(cluster.find((t) => t.category !== "Other") ?? cluster[0]);
      cluster = [];
    };
    for (const t of list) {
      if (
        cluster.length &&
        day(t.terminationDate) - day(cluster[0].terminationDate) >
          DUPLICATE_EXIT_DAYS
      )
        flush();
      cluster.push(t);
    }
    flush();
  }
  return out;
}

export const CATEGORY_COLOR: Record<Category, string> = {
  Voluntary: "#0078AE",
  Involuntary: "#203864",
  Retirement: "#54B948",
  Other: "#A5ADB4",
};

export const TENURE_BANDS = [
  "< 1 yr",
  "1–2 yrs",
  "3–5 yrs",
  "6–10 yrs",
  "11–20 yrs",
  "20+ yrs",
] as const;
export const AGE_BANDS = [
  "< 30",
  "30–39",
  "40–49",
  "50–54",
  "55–59",
  "60–64",
  "65+",
] as const;

export interface EmployeeRow {
  id: string;
  name: string;
  title: string;
  department: string;
  location: string;
  country: string;
  employeeClass: string;
  /** Headcount's employment type ("US - Regular Full-Time"…); see typeOf. */
  employmentType: string;
  businessUnit: string;
  segment: Segment;
  division: Division;
  classGroup: ClassGroup;
  /** Raw class code ("C1", "FR", "Employee - US"); see classCodeOf. */
  classCode: string;
  /** false for craft and union positions (excluded from "Core workforce"). */
  core: boolean;
  hireDate: string; // YYYY-MM-DD or ""
  age: number | null;
  /**
   * Set when the snapshot lists the person but a termination date on or
   * before the snapshot was entered later (YYYY-MM-DD).
   */
  termedOn?: string;
}

export interface HireRow {
  id: string;
  name: string;
  title: string;
  department: string;
  location: string;
  employeeClass: string;
  businessUnit: string;
  segment: Segment;
  division: Division;
  classGroup: ClassGroup;
  /** Raw class code ("C1", "FR", "Employee - US"); see classCodeOf. */
  classCode: string;
  /** Employment type from the person's latest headcount snapshot. */
  employmentType: string;
  core: boolean;
  hireDate: string;
}

export interface TermRow {
  id: string;
  name: string;
  title: string;
  department: string;
  employeeClass: string;
  businessUnit: string;
  segment: Segment;
  division: Division;
  classGroup: ClassGroup;
  /** Raw class code ("C1", "FR", "Employee - US"); see classCodeOf. */
  classCode: string;
  /** Employment type from the person's latest headcount snapshot. */
  employmentType: string;
  core: boolean;
  hireDate: string;
  terminationDate: string;
  /** TermDescription (falls back to the code). */
  reason: string;
  /** Term_Reason as recorded; reason categories are mapped from it. */
  reasonCode: string;
  category: Category;
  /** Data-correction rows (not real exits) unless re-categorized. */
  excluded?: boolean;
}

export interface SnapshotPoint {
  date: string;
  segment: Segment;
  division: Division;
  classGroup: ClassGroup;
  classCode: string;
  /** Employment type from the person's latest headcount snapshot. */
  employmentType: string;
  core: boolean;
  /** Terminated on or before the snapshot date (entered later). */
  termed?: boolean;
  hc: number;
}

export interface HireHistoryRow {
  group: string;
  years: Record<string, number>;
}

export interface HrPayload {
  asOf: string | null;
  snapshots: SnapshotPoint[];
  roster: EmployeeRow[];
  hires: HireRow[];
  terms: TermRow[];
  hireHistory: HireHistoryRow[];
  loadedAt: string;
  /** Data-source problems the app worked around (e.g. a removed column). */
  warnings?: string[];
}

/**
 * Voluntary turnover % as previously reported to the board (HR Update deck).
 * Termination detail in Catalog_HR starts in 2025, so years before that are
 * not computable from the catalog; they are shown as a labelled reference
 * series alongside the live figures.
 */
export const BOARD_REPORTED_VOL_TURNOVER: Record<string, number> = {
  "2019": 8.95,
  "2020": 8.27,
  "2021": 10.45,
  "2022": 11.86,
  "2023": 10.13,
  "2024": 8.51,
  "2025": 7.15,
};

/** Board guidance: voluntary turnover trending under 10%. */
export const VOL_TURNOVER_THRESHOLD = 10;

/** NewHireTrending's "Group" column → board segment. */
export const HISTORY_GROUP_SEGMENT: Record<string, Segment> = {
  WM: "WM",
  Corp: "Corporate",
  "D&D": "D&D",
  ESFS: "FSI",
  ESNS: "ESNS",
};

// ---------------------------------------------------------------- helpers

/** "Bear Creek (167)" → "Bear Creek"; "Project Manager 3 (69567)" → "Project Manager 3". */
export function clean(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v || v.toUpperCase() === "N/A") return "";
  return (
    v
      .replace(/\s*\([^()]*\)\s*$/, "")
      .replace(/\s+,/g, ",")
      .trim() || v
  );
}

const KEEP_UPPER =
  /^(D&D|G&A|LP&D|ES|ESNS|ESW|ESWO|TMI-2|TN|SC|NC|WM|WMG|LLRW|OH|QA|IT|HR|US|LWP|CA)$/;

/**
 * Departments arrive as "21700 - REACTOR D&D OVERHEAD", "21700 - Reactor D&D
 * Overhead" or "Reactor D&D Overhead (21700 - …)". Strip the cost-center code
 * and normalize all-caps spellings so one department counts once.
 */
export function cleanDepartment(value: string | null | undefined): string {
  let v = clean(value)
    .replace(/^\d{3,}\s*-\s*/, "")
    .trim();
  if (v && v === v.toUpperCase() && /[A-Z]{3,}/.test(v)) {
    v = v
      .toLowerCase()
      .split(/(\s+|-)/)
      .map((w) => {
        const up = w.toUpperCase();
        if (KEEP_UPPER.test(up)) return up;
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join("");
  }
  return v;
}

const VOLUNTARY_PHRASES = new Set(["RESIGN - WITH NOTICE", "OTHER EMPLOYMENT"]);
const INVOLUNTARY_PHRASES = new Set([
  "REDUCTION OF FORCE",
  "VIOLATE OF CO POLICY/NO REHIRE",
]);

/** Voluntary / Involuntary / Retirement / Other, derived from the reason code. */
export function categorize(reason: string): Category {
  const r = reason.trim().toUpperCase();
  if (!r) return "Other";
  if (r.includes("DECEASED")) return "Other";
  if (r === "R" || r.includes("RETIRE")) return "Retirement";
  if (r.startsWith("INVOL") || INVOLUNTARY_PHRASES.has(r)) return "Involuntary";
  if (r.startsWith("VOL") || VOLUNTARY_PHRASES.has(r)) return "Voluntary";
  if (/^[A-Z]{2,8}$/.test(r)) {
    if (r.startsWith("V")) return "Voluntary";
    if (r.startsWith("I")) return "Involuntary";
  }
  return "Other";
}

/** Data-correction rows in the termination feed that are not real exits. */
export function isDataCorrection(reason: string): boolean {
  const r = reason.trim().toUpperCase();
  return r.includes("WRONG INACTIVE DATE") || r === "DATA CHANGE";
}

export function yearsBetween(from: string, to: string): number | null {
  if (!from || !to || from < "1950" || from > to) return null;
  return (Date.parse(to) - Date.parse(from)) / (365.25 * 86_400_000);
}

export function tenureBand(years: number | null): string | null {
  if (years == null) return null;
  if (years < 1) return TENURE_BANDS[0];
  if (years < 3) return TENURE_BANDS[1];
  if (years < 6) return TENURE_BANDS[2];
  if (years < 11) return TENURE_BANDS[3];
  if (years < 21) return TENURE_BANDS[4];
  return TENURE_BANDS[5];
}

export function ageBand(age: number | null): string | null {
  if (age == null || age < 14 || age > 100) return null;
  if (age < 30) return AGE_BANDS[0];
  if (age < 40) return AGE_BANDS[1];
  if (age < 50) return AGE_BANDS[2];
  if (age < 55) return AGE_BANDS[3];
  if (age < 60) return AGE_BANDS[4];
  if (age < 65) return AGE_BANDS[5];
  return AGE_BANDS[6];
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export const monthLabel = (ym: string) =>
  `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
export const monthName = (m: number) => MONTHS[m];

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
