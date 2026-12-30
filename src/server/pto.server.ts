import { sqlQuery } from "./incorta";

import type { PtoPayload, PtoRow, PtoSource } from "@/lib/hr/pto";

// PTO for the command center, read live as the signed-in user. Definitions
// follow the HR PTO app (Combined tab), agreed with the business:
//
// ADP (PTO_Balances): time-off balances per employee and accrual code at the
// latest snapshot (AS_OF_DATE).
//   Beginning = prior year ending balance, Used = taken to date,
//   Current = available balance, Accrued = Current − Beginning + Used.
//
// Penta (PTO_ESNS_History): ESNS hour entries by PTO year (no entry date).
//   Accrued = positive hours in the year, Used = −(negative hours),
//   Beginning (VACA/VACB only) = all hours of earlier PTO years,
//   Current = Beginning + Accrued − Used.
//
// Both use the same employee numbers as Catalog_HR Headcount.
//
// The views live in Catalog_HR (copied from Penta_Paycode). Until that copy
// exists the old Penta_Paycode names are read instead.

const VIEWS = {
  catalog: {
    balances: '"Catalog_HR"."PTO_Balances"',
    history: '"Catalog_HR"."PTO_ESNS_History"',
    schedule: '"Catalog_HR"."PTO_Accrual_Schedule"',
  },
  legacy: {
    balances: '"Penta_Paycode"."ES_PTO"',
    history: '"Penta_Paycode"."ESNS_PTO"',
    schedule: '"Penta_Paycode"."PTO_Schedule"',
  },
} as const;
type Views = (typeof VIEWS)[keyof typeof VIEWS];

const BASICS = '"Catalog_HR"."EmployeeBasics"';

/** Accrual codes that are not time off. */
const NOT_TIME_OFF = ["NA", "Regular Hours"];
/** Penta codes that carry a running balance across PTO years. */
const BALANCE_CODES = ["VACA", "VACB"];

/** Fixed string constants as a SQL list (never user input). */
const sqlList = (xs: readonly string[]) =>
  xs.map((x) => `'${x.replace(/'/g, "''")}'`).join(", ");

const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

const isMissingView = (e: unknown) =>
  /not found|does not exist|no table named|table .* not exist|unknown table|No field named/i.test(
    String((e as Error)?.message ?? e),
  );

async function pickViews(request: Request): Promise<Views> {
  try {
    await sqlQuery(
      request,
      `SELECT "AS_OF_DATE" FROM ${VIEWS.catalog.balances} LIMIT 1`,
    );
    await sqlQuery(
      request,
      `SELECT "PTO_Year" FROM ${VIEWS.catalog.history} LIMIT 1`,
    );
    return VIEWS.catalog;
  } catch (e) {
    if (!isMissingView(e)) throw e;
    console.warn("PTO: Catalog_HR PTO views not found; reading Penta_Paycode");
    return VIEWS.legacy;
  }
}

export async function loadPtoPayload(request: Request): Promise<PtoPayload> {
  const v = await pickViews(request);

  const asOfRows = await sqlQuery<{ d: string | null }>(
    request,
    `SELECT CAST(MAX("AS_OF_DATE") AS VARCHAR) AS d FROM ${v.balances}`,
  );
  const asOf = asOfRows[0]?.d ? String(asOfRows[0].d).slice(0, 10) : null;
  const year = Number((asOf ?? new Date().toISOString()).slice(0, 4));
  const code = `COALESCE("accrualSummaryData_accrualCode_shortName", "accrualSummaryData_accrualCode_name")`;

  const [adp, penta, schedule, basics] = await Promise.all([
    asOf
      ? sqlQuery<{
          id: string;
          code: string;
          name: string | null;
          beginning: number | null;
          used: number | null;
          current_bal: number | null;
          planned: number | null;
          yrs: number | null;
        }>(
          request,
          `SELECT CAST("Employee_ID" AS VARCHAR) AS id, ${code} AS code,
                  MAX("accrualSummaryData_accrualCode_name") AS name,
                  SUM("accrualSummaryData_reportingPeriodSummaries_priorEndingBalance_vestedHoursAmount")::float8 AS beginning,
                  SUM("accrualSummaryData_dailySummaries_takingToDateHours")::float8 AS used,
                  SUM("accrualSummaryData_dailySummaries_availableBalanceHours")::float8 AS current_bal,
                  SUM("accrualSummaryData_dailySummaries_plannedTakingHours")::float8 AS planned,
                  (CASE WHEN MAX("TimeEmployed") >= 0 THEN MAX("TimeEmployed") END)::float8 AS yrs
           FROM ${v.balances}
           WHERE "AS_OF_DATE" = $1 AND ${code} IS NOT NULL
             AND ${code} NOT IN (${sqlList(NOT_TIME_OFF)})
           GROUP BY 1, 2`,
          [asOf],
        )
      : Promise.resolve([]),
    sqlQuery<{
      id: string;
      code: string;
      accrued: number | null;
      used: number | null;
      net: number | null;
      yrs: number | null;
      beginning: number | null;
    }>(
      request,
      `SELECT m.id, m.code, m.accrued, m.used, m.net, m.yrs, b.balance AS beginning
       FROM (
         SELECT CAST("EMP_ID" AS VARCHAR) AS id, "PTO_CD" AS code,
                SUM(CASE WHEN "HRS" >= 0 THEN "HRS" ELSE 0 END)::float8 AS accrued,
                SUM(CASE WHEN "HRS" < 0 THEN -"HRS" ELSE 0 END)::float8 AS used,
                SUM("HRS")::float8 AS net,
                (CASE WHEN MAX("Time_Employed") BETWEEN 0 AND 70
                      THEN MAX("Time_Employed") END)::float8 AS yrs
         FROM ${v.history}
         WHERE "PTO_Year" = $1 AND "PTO_CD" IS NOT NULL
         GROUP BY 1, 2
       ) m
       LEFT JOIN (
         SELECT CAST("EMP_ID" AS VARCHAR) AS id, "PTO_CD" AS code,
                SUM("HRS")::float8 AS balance
         FROM ${v.history}
         WHERE "PTO_CD" IN (${sqlList(BALANCE_CODES)}) AND "PTO_Year" < $1
         GROUP BY 1, 2
       ) b ON b.id = m.id AND b.code = m.code`,
      [year],
    ),
    sqlQuery<{ yrs: number; days: number; hours: number }>(
      request,
      `SELECT "Years" AS yrs, "Number_of_Days" AS days, "Hours" AS hours
       FROM ${v.schedule} ORDER BY "Years"`,
    ),
    sqlQuery<{
      id: string;
      supervisor: string | null;
      hrm: string | null;
      email: string | null;
    }>(
      request,
      `SELECT CAST("personIdExternal" AS VARCHAR) AS id,
              MAX("defaultFullName") AS supervisor,
              MAX(TRIM("HRMname")) AS hrm,
              MAX("emailAddress") AS email
       FROM ${BASICS} GROUP BY 1`,
    ).catch((e) => {
      // EmployeeBasics is optional for PTO: show balances without it.
      console.warn("PTO: EmployeeBasics unavailable", e);
      return [];
    }),
  ]);

  const rows: PtoRow[] = [];
  const types = new Map<string, { source: PtoSource; code: string; name: string }>();
  const addType = (source: PtoSource, code: string, name: string) =>
    types.set(`${source}:${code}`, { source, code, name });

  for (const r of adp) {
    const beginning = num(r.beginning);
    const used = num(r.used);
    const current = num(r.current_bal);
    addType("ADP", r.code, r.name ?? r.code);
    rows.push({
      source: "ADP",
      id: String(r.id),
      code: r.code,
      beginning,
      accrued: current - beginning + used,
      used,
      current,
      planned: num(r.planned),
      years: numOrNull(r.yrs),
    });
  }
  for (const r of penta) {
    const beginning = BALANCE_CODES.includes(r.code) ? num(r.beginning) : null;
    addType("Penta", r.code, r.code);
    rows.push({
      source: "Penta",
      id: String(r.id),
      code: r.code,
      beginning,
      accrued: num(r.accrued),
      used: num(r.used),
      current: (beginning ?? 0) + num(r.net),
      planned: 0,
      years: numOrNull(r.yrs),
    });
  }

  const people: PtoPayload["people"] = {};
  for (const b of basics) {
    const supervisor = b.supervisor?.trim() || null;
    const hrm = b.hrm?.replace(/\s+/g, " ").replace(/^,\s*|,\s*$/g, "").trim() || null;
    const email = b.email?.trim() || null;
    if (supervisor || hrm || email)
      people[String(b.id)] = { supervisor, hrm, email };
  }

  return {
    asOf,
    year,
    rows,
    types: [...types.values()],
    schedule: schedule.map((s) => ({
      years: Number(s.yrs),
      days: Number(s.days),
      hours: Number(s.hours),
    })),
    people,
    source: v === VIEWS.catalog ? "Catalog_HR" : "Penta_Paycode",
    loadedAt: new Date().toISOString(),
  };
}
