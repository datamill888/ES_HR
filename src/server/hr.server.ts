import { sqlQuery } from "./incorta";

import {
  categorize,
  clean,
  cleanDepartment,
  isDataCorrection,
  segmentOf,
  divisionOf,
  classGroupOf,
  classCodeOf,
  typeOf,
  type EmployeeRow,
  type HireHistoryRow,
  type HireRow,
  type HrPayload,
  type SnapshotPoint,
  type TermRow,
} from "@/lib/hr/shared";

// Every query reads the Catalog_HR business schema only.
const HEADCOUNT = '"Catalog_HR"."Headcount"';
const HIRES = '"Catalog_HR"."NewHireCombined"';
const TERMS = '"Catalog_HR"."Termination"';
const HIRE_TRENDING = '"Catalog_HR"."NewHireTrending"';

// Headcount business rules (the original Headcount app's definition):
// - rows without a business unit are not employees (system/admin accounts);
// - anyone terminated on or before the snapshot is excluded unless rehired;
// - anyone whose job title says Union is excluded (Non-Union titles stay).
const HC_TITLE = `UPPER(COALESCE("Jobcode", ''))`;
const HC_SCOPE = `TRIM(COALESCE("businessUnit", '')) <> ''
  AND NOT (
    "terminationDate" IS NOT NULL
    AND "terminationDate" <= "Snp_Date"
    AND ("Hiredate" IS NULL OR "terminationDate" >= "Hiredate")
  )
  AND NOT (
    ${HC_TITLE} LIKE '%UNION%'
    AND ${HC_TITLE} NOT LIKE '%NON-UNION%'
    AND ${HC_TITLE} NOT LIKE '%NONUNION%'
    AND ${HC_TITLE} NOT LIKE '%NON UNION%'
  )`;

// Craft and union classes, excluded only by the optional "Excl. craft &
// union" view (the board deck's "craft positions not shown").
const HC_CLASS = `UPPER(COALESCE("Employee_Class", ''))`;
const HC_CRAFT = `(
  ${HC_CLASS} LIKE '%CRAFT%'
  OR (${HC_CLASS} LIKE '%UNION%' AND ${HC_CLASS} NOT LIKE '%NONUNION%' AND ${HC_CLASS} NOT LIKE '%NON-UNION%')
)`;

/** Hire/termination class codes for craft (C1–C4) and union (UN, S2) positions. */
const CRAFT_CODES = new Set(["C1", "C2", "C3", "C4", "UN", "S2"]);
const isCoreClass = (cls: string) => !CRAFT_CODES.has(cls.trim().toUpperCase());

const s = (v: unknown) => (v == null ? "" : String(v).trim());
const fullName = (...parts: unknown[]) =>
  parts.map(s).filter(Boolean).join(" ") || "—";
const previousDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

async function loadSnapshots(
  request: Request,
): Promise<{ asOf: string | null; points: SnapshotPoint[] }> {
  const rows = await sqlQuery<{
    d: string;
    bu: string | null;
    craft: number;
    div: string | null;
    cls: string | null;
    et: string | null;
    hc: number;
  }>(
    request,
    // Each person counts once per snapshot, even with several assignments
    // in different business units.
    `SELECT d, bu, craft, div, cls, et, COUNT(*)::float8 AS hc
     FROM (
       SELECT CAST("Snp_Date" AS VARCHAR) AS d,
              "Employee_Id" AS id,
              MIN("businessUnit") AS bu,
              MIN("NewHRDivision") AS div,
              MIN("Employee_Class") AS cls,
              MIN("label_localized") AS et,
              MAX(CASE WHEN ${HC_CRAFT} THEN 1 ELSE 0 END) AS craft
       FROM ${HEADCOUNT}
       WHERE "Snp_Date" IS NOT NULL AND ${HC_SCOPE}
       GROUP BY 1, 2
     ) e
     GROUP BY 1, 2, 3, 4, 5, 6`,
  );
  const merged = new Map<string, SnapshotPoint>();
  let asOf: string | null = null;
  for (const r of rows) {
    const date = s(r.d).slice(0, 10);
    const segment = segmentOf(r.bu);
    const core = Number(r.craft) === 0;
    const division = divisionOf(r.div);
    const classGroup = classGroupOf(r.cls);
    const classCode = classCodeOf(r.cls);
    const employmentType = typeOf(r.et);
    const key = `${date}|${segment}|${core}|${division}|${classCode}|${employmentType}`;
    const p = merged.get(key) ?? {
      date,
      segment,
      division,
      classGroup,
      classCode,
      employmentType,
      core,
      hc: 0,
    };
    p.hc += Number(r.hc) || 0;
    merged.set(key, p);
    if (!asOf || date > asOf) asOf = date;
  }
  return {
    asOf,
    points: [...merged.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export async function loadRoster(
  request: Request,
  asOf: string,
): Promise<EmployeeRow[]> {
  const rows = await sqlQuery<Record<string, unknown>>(
    request,
    `SELECT CAST("Employee_Id" AS VARCHAR) AS id,
            "Display_Name" AS name,
            "Jobcode" AS title,
            "Department" AS department,
            "Location" AS location,
            "Country" AS country,
            "Employee_Class" AS employee_class,
            "label_localized" AS employment_type,
            "businessUnit" AS bu,
            "NewHRDivision" AS division,
            CAST("Isprimaryassignment" AS VARCHAR) AS is_primary,
            to_char("Hiredate", 'YYYY-MM-DD') AS hire_date,
            FLOOR(("Snp_Date" - CAST("Dateofbirth" AS DATE)) / 365.25)::float8 AS age,
            CASE WHEN ${HC_CRAFT} THEN 1 ELSE 0 END AS craft
     FROM ${HEADCOUNT}
     WHERE "Snp_Date" = CAST($1 AS DATE) AND ${HC_SCOPE}`,
    [asOf],
  );
  // One row per person: prefer their primary assignment.
  const byId = new Map<string, { row: EmployeeRow; primary: boolean }>();
  for (const r of rows) {
    const id = s(r.id);
    if (!id) continue;
    const primary = s(r.is_primary).toLowerCase() === "true";
    const existing = byId.get(id);
    if (existing && (existing.primary || !primary)) continue;
    const age = r.age == null ? null : Number(r.age);
    byId.set(id, {
      primary,
      row: {
        id,
        name: s(r.name) || "—",
        title: clean(s(r.title)),
        department: cleanDepartment(s(r.department)),
        location: clean(s(r.location)),
        country: s(r.country) === "USA" ? "United States" : s(r.country),
        employeeClass: s(r.employee_class),
        employmentType: typeOf(s(r.employment_type)),
        businessUnit: s(r.bu),
        segment: segmentOf(s(r.bu)),
        division: divisionOf(s(r.division)),
        classGroup: classGroupOf(s(r.employee_class)),
        classCode: classCodeOf(s(r.employee_class)),
        core: Number(r.craft) === 0,
        hireDate: s(r.hire_date),
        age: Number.isFinite(age) ? age : null,
      },
    });
  }
  return [...byId.values()].map((v) => v.row);
}

/**
 * Employment type per employee, from their most recent headcount snapshot
 * (the termination and hire feeds don't carry it).
 */
async function loadTypes(request: Request): Promise<Map<string, string>> {
  const rows = await sqlQuery<{ id: string; t: string | null }>(
    request,
    `SELECT CAST(h."Employee_Id" AS VARCHAR) AS id, MIN(h."label_localized") AS t
     FROM ${HEADCOUNT} h
     JOIN (SELECT "Employee_Id" AS eid, MAX("Snp_Date") AS d
           FROM ${HEADCOUNT}
           WHERE "label_localized" IS NOT NULL
           GROUP BY 1) m
       ON m.eid = h."Employee_Id" AND m.d = h."Snp_Date"
     WHERE h."label_localized" IS NOT NULL
     GROUP BY 1`,
  );
  return new Map(rows.map((r) => [s(r.id), s(r.t)]));
}

async function loadHires(request: Request): Promise<HireRow[]> {
  const rows = await sqlQuery<Record<string, unknown>>(
    request,
    `SELECT "EmployeeID" AS id, "FirstName" AS first_name, "LastName" AS last_name,
            "Jobtitle" AS title, "Department" AS department, "Location" AS location,
            "EmploymentClass" AS employee_class, "BusinessUnit" AS bu,
            "NewDivsion" AS division,
            to_char("Hiredate", 'YYYY-MM-DD') AS hire_date
     FROM ${HIRES}
     WHERE "Hiredate" IS NOT NULL`,
  );
  return rows.map((r) => {
    const cls = s(r.employee_class);
    return {
      id: s(r.id),
      name: fullName(r.first_name, r.last_name),
      title: clean(s(r.title)),
      department: cleanDepartment(s(r.department)),
      location: clean(s(r.location)),
      employeeClass: cls,
      businessUnit: s(r.bu),
      segment: segmentOf(s(r.bu)),
      division: divisionOf(s(r.division)),
      classGroup: classGroupOf(cls),
      classCode: classCodeOf(cls),
      employmentType: "",
      core: isCoreClass(cls),
      hireDate: s(r.hire_date),
    };
  });
}

async function loadTerms(request: Request): Promise<TermRow[]> {
  // Placeholder dates (1999-01-01 history rows and far-future sentinels) are
  // not real exits, so only 2000–2099 dates are read.
  const rows = await sqlQuery<Record<string, unknown>>(
    request,
    `SELECT "EmpemploymentPersonidexternal" AS id, "FirstName" AS first_name,
            "LastName" AS last_name, "Jobtitle" AS title, "Department" AS department,
            "EmploymentClass" AS employee_class, "BusinessUnit" AS bu,
            "NewDivision" AS division,
            to_char("Hiredate", 'YYYY-MM-DD') AS hire_date,
            to_char("Terminationdate", 'YYYY-MM-DD') AS term_date,
            "Term_Reason" AS reason, "TermDescription" AS description
     FROM ${TERMS}
     WHERE "Terminationdate" >= DATE '2000-01-01' AND "Terminationdate" < DATE '2100-01-01'`,
  );
  const out: TermRow[] = [];
  for (const r of rows) {
    const recorded = s(r.term_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(recorded)) continue;
    const code = s(r.reason);
    const description = s(r.description) || code;
    const cls = s(r.employee_class);
    out.push({
      id: s(r.id),
      name: fullName(r.first_name, r.last_name),
      title: clean(s(r.title)),
      department: cleanDepartment(s(r.department)),
      employeeClass: cls,
      businessUnit: s(r.bu),
      segment: segmentOf(s(r.bu)),
      division: divisionOf(s(r.division)),
      classGroup: classGroupOf(cls),
      classCode: classCodeOf(cls),
      employmentType: "",
      core: isCoreClass(cls),
      hireDate: s(r.hire_date),
      // The feed records the day after the last day worked.
      terminationDate: previousDay(recorded),
      reason: description || "(No reason given)",
      reasonCode: code || "(Blank)",
      category: categorize(code),
      // Kept so users can re-categorize them; dropped by default.
      excluded: isDataCorrection(code),
    });
  }
  return out;
}

const HISTORY_YEARS = [
  "2019",
  "2020",
  "2021",
  "2022",
  "2023",
  "2024",
  "2025",
  "2026",
];

async function loadHireHistory(request: Request): Promise<HireHistoryRow[]> {
  const cols = HISTORY_YEARS.map(
    (y) => `"_0${y.slice(2)}"::float8 AS y${y}`,
  ).join(", ");
  const rows = await sqlQuery<Record<string, unknown>>(
    request,
    `SELECT "Group" AS grp, ${cols} FROM ${HIRE_TRENDING}`,
  );
  const byGroup = new Map<string, HireHistoryRow>();
  for (const r of rows) {
    const group = s(r.grp) || "Other";
    const row = byGroup.get(group) ?? { group, years: {} };
    for (const y of HISTORY_YEARS)
      row.years[y] = (row.years[y] ?? 0) + (Number(r[`y${y}`]) || 0);
    byGroup.set(group, row);
  }
  return [...byGroup.values()];
}

/** Days from a hire to an exit counted as a no-start (not a real hire). */
const NO_START_DAYS = 5;

/**
 * Hires terminated within 5 days of their hire date never really started
 * (no-shows, rescinded offers, record corrections): drop both the hire and
 * the matching exit so neither inflates the board numbers.
 */
function dropNoStarts(hires: HireRow[], terms: TermRow[]) {
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  const termsById = new Map<string, TermRow[]>();
  for (const t of terms) {
    if (!t.id || t.excluded) continue;
    const list = termsById.get(t.id) ?? [];
    list.push(t);
    termsById.set(t.id, list);
  }
  const dropTerms = new Set<TermRow>();
  const keptHires = hires.filter((h) => {
    if (!h.id || !h.hireDate) return true;
    // terminationDate is the last day worked (one day before the feed's date).
    const match = (termsById.get(h.id) ?? []).find((t) => {
      const d = day(t.terminationDate) - day(h.hireDate);
      return d >= -1 && d <= NO_START_DAYS;
    });
    if (!match) return true;
    dropTerms.add(match);
    return false;
  });
  const quick = (t: TermRow) => {
    if (!t.hireDate) return false;
    const d = day(t.terminationDate) - day(t.hireDate);
    return d >= -1 && d <= NO_START_DAYS;
  };
  return {
    hires: keptHires,
    terms: terms.filter((t) => !dropTerms.has(t) && !quick(t)),
  };
}

export async function loadHrPayload(request: Request): Promise<HrPayload> {
  const [snap, hires, terms, hireHistory, types] = await Promise.all([
    loadSnapshots(request),
    loadHires(request),
    loadTerms(request),
    loadHireHistory(request).catch(() => [] as HireHistoryRow[]),
    loadTypes(request).catch(() => new Map<string, string>()),
  ]);
  for (const r of [...hires, ...terms])
    r.employmentType = typeOf(types.get(r.id));
  const roster = snap.asOf ? await loadRoster(request, snap.asOf) : [];
  const { hires: keptHires, terms: keptTerms } = dropNoStarts(hires, terms);
  return {
    asOf: snap.asOf,
    snapshots: snap.points,
    roster,
    hires: keptHires,
    terms: keptTerms,
    hireHistory,
    loadedAt: new Date().toISOString(),
  };
}
