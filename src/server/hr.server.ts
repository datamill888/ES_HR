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

// Headcount business rules:
// - rows without a business unit are not employees (system/admin accounts);
// - people with a termination date on or before the snapshot (unless
//   rehired) are kept but flagged (HC_TERMED): a snapshot is SuccessFactors'
//   list of active people that day, but termination dates are filled in on
//   it later. "As recorded" counts them (matches the weekly SuccessFactors
//   reports); "With later terminations" leaves them out;
// - union-hall records are excluded: job titles that START with "Union"
//   ("Union 1180 Laborers (239446)", "Union 404 Ironworkers"…), the TMI-2 JV
//   union records before the April 2026 move into EnergySolutions.
// The original Headcount app dropped any title CONTAINING "Union", which also
// removed active S2 staff-union employees whose titles say e.g. "PF SALARIED
// STAFF UNION EMPLOYEE" while same-class colleagues counted; those now count,
// matching the SuccessFactors headcount report.
const HC_TERMED = `("terminationDate" IS NOT NULL
    AND "terminationDate" <= "Snp_Date"
    AND ("Hiredate" IS NULL OR "terminationDate" >= "Hiredate"))`;
/** MIN over the assignments not terminated at the snapshot, else over all. */
const live = (expr: string) =>
  `COALESCE(MIN(CASE WHEN NOT ${HC_TERMED} THEN ${expr} END), MIN(${expr}))`;
const HC_SCOPE = `TRIM(COALESCE("businessUnit", '')) <> ''
  AND UPPER(TRIM(COALESCE("Jobcode", ''))) NOT LIKE 'UNION %'`;

// Craft and union classes, excluded only by the optional "Excl. craft &
// union" view (the board deck's "craft positions not shown").
const hcCraft = (col: Col) => {
  const cls = `UPPER(COALESCE(${col("Employee_Class")}, ''))`;
  return `(
  ${cls} LIKE '%CRAFT%'
  OR (${cls} LIKE '%UNION%' AND ${cls} NOT LIKE '%NONUNION%' AND ${cls} NOT LIKE '%NON-UNION%')
)`;
};

/** Hire/termination class codes for craft (C1–C4) and union (UN, S2) positions. */
/** Headcount columns the app can live without. */
const HC_OPTIONAL = [
  "NewHRDivision",
  "Employee_Class",
  "label_localized",
  "Location",
  "Department",
  "Country",
  "Display_Name",
  "Isprimaryassignment",
] as const;

const CRAFT_CODES = new Set(["C1", "C2", "C3", "C4", "UN", "S2"]);
// Codes ("C1") and Headcount-style labels ("C1-Craft-Union") both work.
const isCoreClass = (cls: string) =>
  !CRAFT_CODES.has(classCodeOf(cls).toUpperCase());

const s = (v: unknown) => (v == null ? "" : String(v).trim());
const fullName = (...parts: unknown[]) =>
  parts.map(s).filter(Boolean).join(" ") || "—";
/** Quotes a column, or gives NULL when the view no longer has it. */
type Col = (name: string) => string;

/**
 * Runs a query whose descriptive columns may have been removed from the
 * business view (someone editing Catalog_HR). When the engine reports
 * "No field named X" for one of `optional`, that column is read as NULL and
 * the query retried, and a warning is recorded — the app keeps working
 * instead of failing to load. Any other error, or a missing required
 * column, still throws.
 */
async function tolerantQuery<T extends Record<string, unknown>>(
  request: Request,
  view: string,
  optional: readonly string[],
  build: (col: Col) => string,
  warnings: string[],
  params?: unknown[],
): Promise<T[]> {
  const missing = new Set<string>();
  const col: Col = (name) =>
    missing.has(name) ? "CAST(NULL AS VARCHAR)" : `"${name}"`;
  for (;;) {
    try {
      const rows = await sqlQuery<T>(request, build(col), params);
      for (const m of missing)
        warnings.push(`${view} no longer has the column “${m}”.`);
      return rows;
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      const field = /No field named ([\w"]+(?:\.[\w"]+)*)/i
        .exec(msg)?.[1]
        .replace(/"/g, "")
        .split(".")
        .pop()
        ?.toLowerCase();
      const hit = optional.find(
        (o) => o.toLowerCase() === field && !missing.has(o),
      );
      if (!hit) throw e;
      console.warn(`${view}: column ${hit} missing; reading it as NULL`);
      missing.add(hit);
    }
  }
}

const previousDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

async function loadSnapshots(
  request: Request,
  warnings: string[],
): Promise<{ asOf: string | null; points: SnapshotPoint[] }> {
  const rows = await tolerantQuery<{
    d: string;
    bu: string | null;
    craft: number;
    div: string | null;
    cls: string | null;
    et: string | null;
    termed: number;
    hc: number;
  }>(
    request,
    "Catalog_HR.Headcount",
    HC_OPTIONAL,
    (col) =>
      // Each person counts once per snapshot, even with several assignments
      // in different business units.
      // A person is flagged terminated only when every assignment is; their
      // attributes come from the assignments still open when there are any.
      `SELECT d, bu, craft, div, cls, et, termed, COUNT(*)::float8 AS hc
     FROM (
       SELECT CAST("Snp_Date" AS VARCHAR) AS d,
              "Employee_Id" AS id,
              ${live(`"businessUnit"`)} AS bu,
              ${live(col("NewHRDivision"))} AS div,
              ${live(col("Employee_Class"))} AS cls,
              ${live(col("label_localized"))} AS et,
              COALESCE(
                MAX(CASE WHEN NOT ${HC_TERMED} THEN (CASE WHEN ${hcCraft(col)} THEN 1 ELSE 0 END) END),
                MAX(CASE WHEN ${hcCraft(col)} THEN 1 ELSE 0 END)
              ) AS craft,
              MIN(CASE WHEN ${HC_TERMED} THEN 1 ELSE 0 END) AS termed
       FROM ${HEADCOUNT}
       WHERE "Snp_Date" IS NOT NULL AND ${HC_SCOPE}
       GROUP BY 1, 2
     ) e
     GROUP BY 1, 2, 3, 4, 5, 6, 7`,
    warnings,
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
    const termed = Number(r.termed) === 1;
    const key = `${date}|${segment}|${core}|${division}|${classCode}|${employmentType}|${termed}`;
    const p = merged.get(key) ?? {
      date,
      segment,
      division,
      classGroup,
      classCode,
      employmentType,
      core,
      termed,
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
  warnings: string[] = [],
): Promise<EmployeeRow[]> {
  const rows = await tolerantQuery<Record<string, unknown>>(
    request,
    "Catalog_HR.Headcount",
    HC_OPTIONAL,
    (col) =>
      `SELECT CAST("Employee_Id" AS VARCHAR) AS id,
            ${col("Display_Name")} AS name,
            "Jobcode" AS title,
            ${col("Department")} AS department,
            ${col("Location")} AS location,
            ${col("Country")} AS country,
            ${col("Employee_Class")} AS employee_class,
            ${col("label_localized")} AS employment_type,
            "businessUnit" AS bu,
            ${col("NewHRDivision")} AS division,
            CAST(${col("Isprimaryassignment")} AS VARCHAR) AS is_primary,
            to_char("Hiredate", 'YYYY-MM-DD') AS hire_date,
            FLOOR(("Snp_Date" - CAST("Dateofbirth" AS DATE)) / 365.25)::float8 AS age,
            CASE WHEN ${hcCraft(col)} THEN 1 ELSE 0 END AS craft,
            CASE WHEN ${HC_TERMED} THEN 1 ELSE 0 END AS termed,
            to_char("terminationDate", 'YYYY-MM-DD') AS term_date
     FROM ${HEADCOUNT}
     WHERE "Snp_Date" = CAST($1 AS DATE) AND ${HC_SCOPE}`,
    warnings,
    [asOf],
  );
  // One row per person: prefer an assignment not yet terminated, then the
  // primary one. A person is flagged terminated only if every row is.
  const rank = (r: Record<string, unknown>) =>
    (Number(r.termed) === 1 ? 0 : 2) +
    (s(r.is_primary).toLowerCase() === "true" ? 1 : 0);
  const byId = new Map<string, { row: EmployeeRow; rank: number }>();
  for (const r of rows) {
    const id = s(r.id);
    if (!id) continue;
    const existing = byId.get(id);
    if (existing && existing.rank >= rank(r)) continue;
    const age = r.age == null ? null : Number(r.age);
    const termed = Number(r.termed) === 1;
    byId.set(id, {
      rank: rank(r),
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
        ...(termed ? { termedOn: s(r.term_date) } : {}),
      },
    });
  }
  return [...byId.values()].map((v) => v.row);
}

/**
 * Employment type per employee, from their most recent headcount snapshot
 * (the termination and hire feeds don't carry it).
 */
async function loadTypes(
  request: Request,
): Promise<Map<string, { type: string; cls: string }>> {
  // Also returns the class, used when a hire or exit record has none.
  const rows = await sqlQuery<{
    id: string;
    t: string | null;
    c: string | null;
  }>(
    request,
    `SELECT CAST(h."Employee_Id" AS VARCHAR) AS id,
            MIN(h."label_localized") AS t, MIN(h."Employee_Class") AS c
     FROM ${HEADCOUNT} h
     JOIN (SELECT "Employee_Id" AS eid, MAX("Snp_Date") AS d
           FROM ${HEADCOUNT}
           GROUP BY 1) m
       ON m.eid = h."Employee_Id" AND m.d = h."Snp_Date"
     GROUP BY 1`,
  );
  return new Map(rows.map((r) => [s(r.id), { type: s(r.t), cls: s(r.c) }]));
}

async function loadHires(
  request: Request,
  warnings: string[],
): Promise<HireRow[]> {
  const rows = await tolerantQuery<Record<string, unknown>>(
    request,
    "Catalog_HR.NewHireCombined",
    [
      "FirstName",
      "LastName",
      "Jobtitle",
      "Department",
      "Location",
      "EmploymentClass",
      "BusinessUnit",
      "NewDivsion",
    ],
    (col) =>
      `SELECT "EmployeeID" AS id, ${col("FirstName")} AS first_name,
            ${col("LastName")} AS last_name, ${col("Jobtitle")} AS title,
            ${col("Department")} AS department, ${col("Location")} AS location,
            ${col("EmploymentClass")} AS employee_class,
            ${col("BusinessUnit")} AS bu, ${col("NewDivsion")} AS division,
            to_char("Hiredate", 'YYYY-MM-DD') AS hire_date
     FROM ${HIRES}
     WHERE "Hiredate" IS NOT NULL`,
    warnings,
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

async function loadTerms(
  request: Request,
  warnings: string[],
): Promise<TermRow[]> {
  // Placeholder dates (1999-01-01 history rows and far-future sentinels) are
  // not real exits, so only 2000–2099 dates are read.
  const rows = await tolerantQuery<Record<string, unknown>>(
    request,
    "Catalog_HR.Termination",
    [
      "FirstName",
      "LastName",
      "Jobtitle",
      "Department",
      "EmploymentClass",
      "BusinessUnit",
      "NewDivision",
      "TermDescription",
    ],
    (col) =>
      `SELECT "EmpemploymentPersonidexternal" AS id, ${col("FirstName")} AS first_name,
            ${col("LastName")} AS last_name, ${col("Jobtitle")} AS title,
            ${col("Department")} AS department,
            ${col("EmploymentClass")} AS employee_class,
            ${col("BusinessUnit")} AS bu, ${col("NewDivision")} AS division,
            to_char("Hiredate", 'YYYY-MM-DD') AS hire_date,
            to_char("Terminationdate", 'YYYY-MM-DD') AS term_date,
            "Term_Reason" AS reason, ${col("TermDescription")} AS description
     FROM ${TERMS}
     WHERE "Terminationdate" >= DATE '2000-01-01' AND "Terminationdate" < DATE '2100-01-01'`,
    warnings,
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
  const warnings: string[] = [];
  const [snap, hires, terms, hireHistory, people] = await Promise.all([
    loadSnapshots(request, warnings),
    loadHires(request, warnings),
    loadTerms(request, warnings),
    loadHireHistory(request).catch(() => [] as HireHistoryRow[]),
    loadTypes(request).catch(
      () => new Map<string, { type: string; cls: string }>(),
    ),
  ]);
  let classFilled = 0;
  for (const r of [...hires, ...terms]) {
    const p = people.get(r.id);
    r.employmentType = typeOf(p?.type);
    // No class on the hire/exit record (e.g. the column was removed from the
    // view): use the class from the person's latest headcount snapshot.
    if (!r.employeeClass && p?.cls) {
      r.classCode = classCodeOf(p.cls);
      r.employeeClass = r.classCode;
      r.classGroup = classGroupOf(p.cls);
      r.core = isCoreClass(r.classCode);
      classFilled++;
    }
  }
  if (classFilled && warnings.some((w) => w.includes("EmploymentClass")))
    warnings.push(
      `Employee class for ${classFilled.toLocaleString("en-US")} hires and exits was taken from Headcount instead.`,
    );
  const roster = snap.asOf
    ? await loadRoster(request, snap.asOf, warnings)
    : [];
  const { hires: keptHires, terms: keptTerms } = dropNoStarts(hires, terms);
  return {
    asOf: snap.asOf,
    snapshots: snap.points,
    roster,
    hires: keptHires,
    terms: keptTerms,
    hireHistory,
    loadedAt: new Date().toISOString(),
    warnings,
  };
}
