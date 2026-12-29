import type { ReactNode } from "react";

import type { Model } from "@/lib/hr/model";
import { useDrillers } from "./drill-context";
import {
  AGE_BANDS,
  CATEGORY_COLOR,
  GROUP_BY_LABEL,
  classCodeName,
  GROUP_COLOR,
  GROUP_LABEL,
  GROUP_SHORT,
  SEGMENTS,
  VOL_TURNOVER_THRESHOLD,
  formatDate,
  ageBand,
  tenureBand,
  yearsBetween,
  type EmployeeRow,
  type HireHistoryRow,
  type HireRow,
  type TermRow,
} from "@/lib/hr/shared";

import {
  Distribution,
  ExitsBySegment,
  HeadcountBridge,
  HeadcountTrend,
  HireHistory,
  HiresBySegmentMonth,
  MonthlyFlow,
  SegmentDonut,
  TenureAtExit,
  TermsByMonth,
  TurnoverTrend,
} from "./charts";
import { fmt1, fmtDelta, fmtInt, fmtPct, fmtShare } from "./format";
import { DataTable, SegmentScorecard, type Column } from "./tables";
import { BoardUpdatePanel } from "./board-update";
import { BarList, Kpi, Panel, SegmentDot } from "./ui";
import { DefineTurnoverButton } from "./reason-categories";

const periodLabel = (m: Model) =>
  m.periodEnd.startsWith(String(m.year)) && m.periodEnd < `${m.year}-12-31`
    ? `${m.year} YTD`
    : String(m.year);

// ---------------------------------------------------------------- narrative

function insights(m: Model): { title: string; items: ReactNode[] }[] {
  const k = m.kpi;
  const p = periodLabel(m);
  const growth = [...m.hcBySegment].sort(
    (a, b) => b.hc - b.start - (a.hc - a.start),
  );
  const up = growth[0];
  const down = growth[growth.length - 1];
  const hiringLeader = [...m.hcBySegment].sort((a, b) => b.hires - a.hires)[0];
  const topReason = m.breakdown.termReason[0];
  const topHireLoc = m.breakdown.hireLocation[0];
  const vt = k.volTurnover;

  const workforce: ReactNode[] = [
    <>
      Headcount of <b>{fmtInt(k.headcount)}</b> as of {formatDate(m.endDate)},{" "}
      <b>{fmtDelta(k.netChange)}</b> vs. {formatDate(m.startDate)} opening.
    </>,
  ];
  if (vt != null)
    workforce.push(
      <>
        Voluntary turnover{" "}
        {vt < VOL_TURNOVER_THRESHOLD ? "trending under" : "above"}{" "}
        {VOL_TURNOVER_THRESHOLD}% at <b>{fmtPct(vt)}</b> annualized (
        {fmtInt(k.voluntary)} voluntary exits, {p}).
      </>,
    );
  if (up && up.hc - up.start > 0)
    workforce.push(
      <>
        Largest growth in <b>{GROUP_SHORT[up.segment]}</b> (
        {fmtDelta(up.hc - up.start)})
        {down && down.hc - down.start < 0 ? (
          <>
            ; largest decline in <b>{GROUP_SHORT[down.segment]}</b> (
            {fmtDelta(down.hc - down.start)})
          </>
        ) : null}
        .
      </>,
    );
  workforce.push(
    <>
      <b>{fmtShare(k.retirementEligible)}</b> of employees are 55+
      (retirement-eligible pipeline); average tenure{" "}
      <b>{fmt1(k.avgTenure)} yrs</b>.
    </>,
  );

  const staffing: ReactNode[] = [
    <>
      <b>{fmtInt(k.hires)}</b> new hires {p}
      {hiringLeader && hiringLeader.hires ? (
        <>
          , led by <b>{GROUP_SHORT[hiringLeader.segment]}</b> (
          {fmtInt(hiringLeader.hires)})
        </>
      ) : null}
      {topHireLoc ? (
        <>
          ; top site <b>{topHireLoc.name}</b> ({fmtInt(topHireLoc.value)})
        </>
      ) : null}
      .
    </>,
    <>
      <b>{fmtInt(k.terms)}</b> exits: {fmtInt(k.voluntary)} voluntary,{" "}
      {fmtInt(k.involuntary)} involuntary, {fmtInt(k.retirement)} retirements.
      {topReason ? (
        <>
          {" "}
          Leading reason: <i>{topReason.name}</i> ({fmtInt(topReason.value)}).
        </>
      ) : null}
    </>,
  ];
  if (k.firstYearAttrition != null)
    staffing.push(
      <>
        New-hire retention: <b>{fmtShare(1 - k.firstYearAttrition)}</b> of {p}{" "}
        hires still employed ({fmtInt(k.hireLeft)} have left).
      </>,
    );
  return [
    { title: "Workforce", items: workforce },
    { title: "Staffing", items: staffing },
  ];
}

function Narrative({ model }: { model: Model }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {insights(model).map((g) => (
        <div key={g.title}>
          <div className="mb-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-es-blue">
            {g.title}
          </div>
          <ul className="space-y-2 text-[14px] leading-relaxed text-es-ink">
            {g.items.map((it, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-es-green" />
                <span>{it}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- executive

export function ExecutiveView({
  model,
  history,
}: {
  model: Model;
  history: HireHistoryRow[];
}) {
  const k = model.kpi;
  const p = periodLabel(model);
  const vt = k.volTurnover;
  const dr = useDrillers(model);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi
          onClick={() => dr.employees("Current headcount")}
          label="Headcount"
          value={fmtInt(k.headcount)}
          delta={fmtDelta(k.netChange)}
          tone={k.netChange > 0 ? "good" : k.netChange < 0 ? "bad" : "neutral"}
          sub={`vs. ${formatDate(model.startDate)}`}
          hint="Active employees at the latest snapshot, for the selected segments and workforce scope."
        />
        <Kpi
          onClick={() => dr.hires(`New hires · ${p}`)}
          label={`New hires · ${p}`}
          value={fmtInt(k.hires)}
          accent="#54B948"
          sub={`${fmt1(k.hires / model.monthsElapsed)} per month`}
        />
        <Kpi
          onClick={() => dr.exits(`Exits · ${p}`)}
          label={`Exits · ${p}`}
          value={fmtInt(k.terms)}
          accent="#203864"
          sub={`${fmtInt(k.voluntary)} vol · ${fmtInt(k.involuntary)} invol · ${fmtInt(k.retirement)} retire`}
        />
        <Kpi
          onClick={() =>
            dr.exits(
              `Voluntary exits · ${p}`,
              (t) => t.category === "Voluntary",
            )
          }
          label="Voluntary turnover"
          value={fmtPct(vt)}
          accent={
            vt != null && vt >= VOL_TURNOVER_THRESHOLD ? "#b4232c" : "#54B948"
          }
          delta={
            vt == null
              ? undefined
              : vt < VOL_TURNOVER_THRESHOLD
                ? `under ${VOL_TURNOVER_THRESHOLD}%`
                : `over ${VOL_TURNOVER_THRESHOLD}%`
          }
          tone={
            vt == null
              ? "neutral"
              : vt < VOL_TURNOVER_THRESHOLD
                ? "good"
                : "bad"
          }
          sub="annualized"
          hint="Voluntary exits in the period ÷ average headcount, annualized for partial years."
        />
        <Kpi
          label="New-hire retention"
          value={fmtShare(
            k.firstYearAttrition == null ? null : 1 - k.firstYearAttrition,
          )}
          accent="#0078AE"
          sub={`${fmtInt(k.hireRetained)} of ${fmtInt(k.hires)} still employed`}
          hint="Share of hires in the period who have not since terminated."
        />
        <Kpi
          onClick={() =>
            dr.employees("Age 55+", (r) => r.age != null && r.age >= 55)
          }
          label="Retirement-eligible"
          value={fmtShare(k.retirementEligible)}
          accent="#ED7D31"
          sub={`age 55+ · ${fmtShare(k.age60plus)} are 60+`}
          hint="Share of current employees aged 55 or older — succession-planning exposure."
        />
      </div>

      <Panel
        title="Data highlights"
        subtitle={`Auto-generated from live Catalog_HR data · ${p}`}
      >
        <Narrative model={model} />
      </Panel>

      {/* Mirrors the board slide: editable notes beside the turnover chart. */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <BoardUpdatePanel />
        <Panel
          title="Voluntary turnover %"
          subtitle="Board-reported history with live annualized rate from Catalog_HR"
          actions={<DefineTurnoverButton />}
        >
          <TurnoverTrend model={model} />
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Panel
          title={`Hiring activity — headcount bridge, ${p}`}
          subtitle="Opening headcount → exits → new hires → transfers & reclassifications → current headcount"
        >
          <HeadcountBridge model={model} />
        </Panel>
        <Panel
          title={`${GROUP_BY_LABEL[model.groupBy]} scorecard`}
          subtitle={`${formatDate(model.startDate)} → ${formatDate(model.endDate)}`}
        >
          <SegmentScorecard model={model} />
          <p className="mt-3 text-xs leading-relaxed text-secondary-foreground">
            Turnover is annualized; badges turn red at {VOL_TURNOVER_THRESHOLD}
            %. “Transfers & reclass” in the bridge is the headcount change not
            explained by hires and exits (internal moves between divisions and
            record changes).
          </p>
        </Panel>
      </div>

      <div className="print-break grid gap-5 lg:grid-cols-2">
        <Panel
          title={`Monthly hires vs. exits — ${p}`}
          subtitle="Hires above the line, exits below, net change as the line"
        >
          <MonthlyFlow model={model} />
        </Panel>
        <Panel
          title={`Headcount trend by ${GROUP_BY_LABEL[model.groupBy].toLowerCase()}`}
          subtitle="Month-end snapshots from Catalog_HR.Headcount"
        >
          <HeadcountTrend model={model} />
        </Panel>
      </div>

      <Panel
        title="New hires by year"
        subtitle="Catalog_HR.NewHireTrending · excludes craft and union hires"
      >
        <HireHistory history={history} segments={model.buSegments} />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- workforce

export const rosterColumns: Column<EmployeeRow & { tenure: number | null }>[] =
  [
    {
      key: "name",
      label: "Employee",
      value: (r) => r.name,
      render: (r) => (
        <span className="font-medium">
          {r.name}
          {r.termedOn && (
            <span
              className="ml-2 rounded-full bg-[#fff8e6] px-2 py-0.5 text-[11px] font-medium text-[#b7791f]"
              title="Listed in this snapshot, but a termination date on or before it was entered later"
            >
              Term {formatDate(r.termedOn)} (entered later)
            </span>
          )}
        </span>
      ),
    },
    { key: "id", label: "ID", value: (r) => r.id, width: "84px" },
    { key: "title", label: "Job title", value: (r) => r.title || null },
    {
      key: "segment",
      label: "Segment",
      value: (r) => GROUP_SHORT[r.segment],
      render: (r) => <SegmentDot segment={r.segment} />,
    },
    { key: "division", label: "Division", value: (r) => r.division },
    { key: "classGroup", label: "Class", value: (r) => r.classGroup },
    {
      key: "department",
      label: "Department",
      value: (r) => r.department || null,
    },
    { key: "location", label: "Location", value: (r) => r.location || null },
    {
      key: "employmentType",
      label: "Employment type",
      value: (r) => r.employmentType || null,
    },
    {
      key: "hireDate",
      label: "Hire date",
      value: (r) => r.hireDate || null,
      render: (r) => formatDate(r.hireDate),
    },
    {
      key: "tenure",
      label: "Tenure (yrs)",
      value: (r) => (r.tenure == null ? null : Math.round(r.tenure * 10) / 10),
      align: "right",
    },
  ];

export function WorkforceView({ model }: { model: Model }) {
  const k = model.kpi;
  const dr = useDrillers(model);
  const rows = model.roster.map((r) => ({
    ...r,
    tenure: yearsBetween(r.hireDate, model.asOf ?? ""),
  }));
  const locations = new Set(model.roster.map((r) => r.location).filter(Boolean))
    .size;
  const depts = new Set(model.roster.map((r) => r.department).filter(Boolean))
    .size;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi
          onClick={() => dr.employees("Current headcount")}
          label="Headcount"
          value={fmtInt(k.headcount)}
          sub={`as of ${formatDate(model.endDate)}`}
        />
        <Kpi
          onClick={() => dr.employees("Craft & union", (r) => !r.core)}
          label="Craft & union"
          value={fmtInt(k.craftHeadcount)}
          accent="#7030A0"
          sub={`of ${fmtInt(k.allHeadcount)} total incl. craft`}
        />
        <Kpi
          label="Avg tenure"
          value={`${fmt1(k.avgTenure)} yrs`}
          accent="#54B948"
          sub={`median ${fmt1(k.medianTenure)} yrs`}
        />
        <Kpi
          onClick={() =>
            dr.employees("Age 55+", (r) => r.age != null && r.age >= 55)
          }
          label="Age 55+"
          value={fmtShare(k.retirementEligible)}
          accent="#ED7D31"
          sub={`${fmtShare(k.age60plus)} are 60+`}
        />
        <Kpi
          label="Locations"
          value={fmtInt(locations)}
          accent="#203864"
          sub={`${fmtInt(depts)} departments`}
        />
        <Kpi
          label="Countries"
          value={fmtInt(model.breakdown.country.length)}
          accent="#4472C4"
          sub={model.breakdown.country
            .map((c) => `${c.name} ${fmtInt(c.value)}`)
            .join(" · ")}
        />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Panel
          title={`Headcount by ${GROUP_BY_LABEL[model.groupBy].toLowerCase()}`}
          subtitle={`As of ${formatDate(model.endDate)}`}
        >
          <SegmentDonut model={model} />
        </Panel>
        <Panel
          title="Headcount trend"
          subtitle={`Month-end snapshots, stacked by ${GROUP_BY_LABEL[model.groupBy].toLowerCase()}`}
        >
          <HeadcountTrend model={model} />
        </Panel>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Headcount by new HR division"
          subtitle="Headcount.NewHRDivision · use the Division filter to focus"
        >
          <BarList
            onPick={(n) =>
              dr.employees(`Division · ${n}`, (r) => r.division === n)
            }
            items={model.breakdown.division}
            color="#0078AE"
            total={k.headcount}
          />
        </Panel>
        <Panel
          title="Headcount by employee class"
          subtitle="Grouped classes · use the Class group or Employee class filter to focus"
        >
          <BarList
            onPick={(n) =>
              dr.employees(`Class · ${n}`, (r) => r.classGroup === n)
            }
            items={model.breakdown.classGroup}
            color="#7030A0"
            total={k.headcount}
          />
        </Panel>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Tenure profile"
          subtitle="Years since most recent hire date"
        >
          <Distribution
            data={model.breakdown.tenure}
            highlight={["< 1 yr"]}
            onPick={(n) =>
              dr.employees(
                `Tenure ${n}`,
                (r) =>
                  tenureBand(yearsBetween(r.hireDate, model.asOf ?? "")) === n,
              )
            }
          />
        </Panel>
        <Panel
          title="Age profile"
          subtitle="Green bands are retirement-eligible (55+)"
        >
          <Distribution
            onPick={(n) =>
              dr.employees(`Age ${n}`, (r) => ageBand(r.age) === n)
            }
            data={model.breakdown.age}
            highlight={AGE_BANDS.slice(4) as unknown as string[]}
            color="#4472C4"
          />
        </Panel>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Largest sites" subtitle="Top 12 locations by headcount">
          <BarList
            items={model.breakdown.location}
            total={k.headcount}
            onPick={(n) => dr.employees(n, (r) => r.location === n)}
          />
        </Panel>
        <Panel
          title="Largest departments"
          subtitle="Top 12 departments by headcount"
        >
          <BarList
            onPick={(n) => dr.employees(n, (r) => r.department === n)}
            items={model.breakdown.department}
            color="#203864"
            total={k.headcount}
          />
        </Panel>
        <Panel title="Employment type & class">
          <BarList
            onPick={(n) => dr.employees(n, (r) => r.employmentType === n)}
            items={model.breakdown.employmentType}
            color="#54B948"
            total={k.headcount}
          />
          <div className="my-4 border-t border-separator" />
          <BarList
            onPick={(n) =>
              dr.employees(n, (r) => classCodeName(r.classCode) === n)
            }
            items={model.breakdown.employeeClass.slice(0, 8)}
            color="#7030A0"
            total={k.headcount}
          />
        </Panel>
      </div>
      <Panel
        title="Employee roster"
        subtitle={`${fmtInt(rows.length)} employees as of ${formatDate(model.endDate)}`}
      >
        <DataTable
          rows={rows}
          columns={rosterColumns}
          initialSort={{ key: "name", dir: "asc" }}
          filename={`es-headcount-${model.endDate}`}
          searchPlaceholder="Search name, title, site, department…"
        />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- hiring

export const hireColumns: Column<HireRow & { status: string }>[] = [
  {
    key: "name",
    label: "Employee",
    value: (r) => r.name,
    render: (r) => <span className="font-medium">{r.name}</span>,
  },
  {
    key: "hireDate",
    label: "Hire date",
    value: (r) => r.hireDate,
    render: (r) => formatDate(r.hireDate),
  },
  { key: "title", label: "Job title", value: (r) => r.title || null },
  {
    key: "segment",
    label: "Segment",
    value: (r) => GROUP_SHORT[r.segment],
    render: (r) => <SegmentDot segment={r.segment} />,
  },
  { key: "division", label: "Division", value: (r) => r.division },
  {
    key: "department",
    label: "Department",
    value: (r) => r.department || null,
  },
  { key: "location", label: "Location", value: (r) => r.location || null },
  {
    key: "employeeClass",
    label: "Class",
    value: (r) => r.employeeClass || null,
    width: "70px",
  },
  {
    key: "status",
    label: "Status",
    value: (r) => r.status,
    render: (r) => (
      <span
        className={
          r.status === "Active"
            ? "rounded-full bg-[#e9f7ec] px-2 py-0.5 text-xs font-medium text-[#237a35]"
            : "rounded-full bg-[#fdecec] px-2 py-0.5 text-xs font-medium text-[#b4232c]"
        }
      >
        {r.status}
      </span>
    ),
  },
];

export function HiringView({
  model,
  history,
  allTerms,
}: {
  model: Model;
  history: HireHistoryRow[];
  allTerms: TermRow[];
}) {
  const k = model.kpi;
  const p = periodLabel(model);
  const dr = useDrillers(model);
  const left = new Map<string, string>();
  for (const t of allTerms)
    if (t.id && (!left.get(t.id) || t.terminationDate > left.get(t.id)!))
      left.set(t.id, t.terminationDate);
  const rows = model.hires.map((h) => {
    const d = left.get(h.id);
    return {
      ...h,
      status: d && d >= h.hireDate ? `Left ${formatDate(d)}` : "Active",
    };
  });
  const bySeg = model.segments.map((s) => ({
    name: GROUP_SHORT[s],
    value: model.hires.filter((h) => h.group === s).length,
  }));
  const segColor = Object.fromEntries(
    model.segments.map((s) => [GROUP_SHORT[s], GROUP_COLOR[s]]),
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi
          onClick={() => dr.hires(`New hires · ${p}`)}
          label={`New hires · ${p}`}
          value={fmtInt(k.hires)}
          accent="#54B948"
          sub={`${fmt1(k.hires / model.monthsElapsed)} per month`}
        />
        <Kpi
          label="Still employed"
          value={fmtShare(
            k.firstYearAttrition == null ? null : 1 - k.firstYearAttrition,
          )}
          sub={`${fmtInt(k.hireRetained)} retained · ${fmtInt(k.hireLeft)} left`}
        />
        <Kpi
          label="Hire-to-exit ratio"
          value={k.terms ? `${(k.hires / k.terms).toFixed(2)}×` : "—"}
          accent="#203864"
          sub={`${fmtInt(k.hires)} hires vs ${fmtInt(k.terms)} exits`}
        />
        <Kpi
          label="Hiring sites"
          value={fmtInt(
            new Set(model.hires.map((h) => h.location).filter(Boolean)).size,
          )}
          accent="#ED7D31"
          sub={`${fmtInt(new Set(model.hires.map((h) => h.title).filter(Boolean)).size)} distinct roles`}
        />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel
          title={`Monthly hires by ${GROUP_BY_LABEL[model.groupBy].toLowerCase()} — ${p}`}
        >
          <HiresBySegmentMonth model={model} />
        </Panel>
        <Panel
          title={`Hires by ${GROUP_BY_LABEL[model.groupBy].toLowerCase()}`}
        >
          <BarList
            onPick={(n) => {
              const g = model.segments.find((x) => GROUP_SHORT[x] === n);
              dr.hires(`New hires · ${n}`, (h) => h.group === g);
            }}
            items={bySeg}
            colorOf={(n) => segColor[n] ?? "#0078AE"}
            total={k.hires}
          />
        </Panel>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Top hiring sites">
          <BarList
            items={model.breakdown.hireLocation}
            color="#54B948"
            onPick={(n) =>
              dr.hires(`New hires · ${n}`, (h) => h.location === n)
            }
          />
        </Panel>
        <Panel title="Top hiring departments">
          <BarList
            items={model.breakdown.hireDept}
            color="#0078AE"
            onPick={(n) =>
              dr.hires(`New hires · ${n}`, (h) => h.department === n)
            }
          />
        </Panel>
        <Panel title="Most-hired roles">
          <BarList
            items={model.breakdown.hireTitle}
            color="#203864"
            onPick={(n) => dr.hires(`New hires · ${n}`, (h) => h.title === n)}
          />
        </Panel>
      </div>
      <Panel
        title="New hires by year"
        subtitle="Catalog_HR.NewHireTrending · excludes craft and union hires"
      >
        <HireHistory history={history} segments={model.buSegments} />
      </Panel>
      <Panel
        title="New-hire detail"
        subtitle={`${fmtInt(rows.length)} hires, ${p}`}
      >
        <DataTable
          rows={rows}
          columns={hireColumns}
          initialSort={{ key: "hireDate", dir: "desc" }}
          filename={`es-new-hires-${model.year}`}
          searchPlaceholder="Search name, role, site…"
        />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- attrition

export const termColumns: Column<TermRow & { tenure: number | null }>[] = [
  {
    key: "name",
    label: "Employee",
    value: (r) => r.name,
    render: (r) => <span className="font-medium">{r.name}</span>,
  },
  {
    key: "terminationDate",
    label: "Last day",
    value: (r) => r.terminationDate,
    render: (r) => formatDate(r.terminationDate),
  },
  { key: "title", label: "Job title", value: (r) => r.title || null },
  {
    key: "segment",
    label: "Segment",
    value: (r) => GROUP_SHORT[r.segment],
    render: (r) => <SegmentDot segment={r.segment} />,
  },
  { key: "division", label: "Division", value: (r) => r.division },
  {
    key: "department",
    label: "Department",
    value: (r) => r.department || null,
  },
  {
    key: "category",
    label: "Type",
    value: (r) => r.category,
    render: (r) => (
      <span className="inline-flex items-center gap-1.5">
        <span
          className="size-2 rounded-full"
          style={{ background: CATEGORY_COLOR[r.category] }}
        />
        {r.category}
      </span>
    ),
  },
  { key: "reason", label: "Reason", value: (r) => r.reason },
  {
    key: "tenure",
    label: "Tenure (yrs)",
    value: (r) => (r.tenure == null ? null : Math.round(r.tenure * 10) / 10),
    align: "right",
  },
];

export function AttritionView({ model }: { model: Model }) {
  const k = model.kpi;
  const p = periodLabel(model);
  const dr = useDrillers(model);
  const rows = model.terms.map((t) => ({
    ...t,
    tenure: yearsBetween(t.hireDate, t.terminationDate),
  }));
  const firstYear = rows.filter(
    (r) => tenureBand(r.tenure) === "< 1 yr",
  ).length;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi
          onClick={() => dr.exits(`Exits · ${p}`)}
          label={`Exits · ${p}`}
          value={fmtInt(k.terms)}
          accent="#203864"
          sub={`${fmt1(k.terms / model.monthsElapsed)} per month`}
        />
        <Kpi
          onClick={() =>
            dr.exits(
              `Voluntary exits · ${p}`,
              (t) => t.category === "Voluntary",
            )
          }
          label="Voluntary"
          value={fmtInt(k.voluntary)}
          accent={CATEGORY_COLOR.Voluntary}
          sub={fmtShare(k.terms ? k.voluntary / k.terms : null) + " of exits"}
        />
        <Kpi
          onClick={() =>
            dr.exits(
              `Involuntary exits · ${p}`,
              (t) => t.category === "Involuntary",
            )
          }
          label="Involuntary"
          value={fmtInt(k.involuntary)}
          accent={CATEGORY_COLOR.Involuntary}
          sub={fmtShare(k.terms ? k.involuntary / k.terms : null) + " of exits"}
        />
        <Kpi
          onClick={() =>
            dr.exits(`Retirements · ${p}`, (t) => t.category === "Retirement")
          }
          label="Retirements"
          value={fmtInt(k.retirement)}
          accent={CATEGORY_COLOR.Retirement}
          sub={fmtShare(k.terms ? k.retirement / k.terms : null) + " of exits"}
        />
        <Kpi
          label="Voluntary turnover"
          value={fmtPct(k.volTurnover)}
          accent={
            k.volTurnover != null && k.volTurnover >= VOL_TURNOVER_THRESHOLD
              ? "#b4232c"
              : "#54B948"
          }
          sub={`total ${fmtPct(k.totalTurnover)} · annualized`}
        />
        <Kpi
          label="First-year exits"
          value={fmtInt(firstYear)}
          accent="#ED7D31"
          sub={`${fmtShare(k.earlyExitRate)} left within 90 days`}
        />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={`Monthly exits by type — ${p}`}>
          <TermsByMonth model={model} />
        </Panel>
        <Panel
          title="Voluntary turnover %"
          subtitle="Board-reported history with live annualized rate"
          actions={<DefineTurnoverButton />}
        >
          <TurnoverTrend model={model} />
        </Panel>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title={`Exits by ${GROUP_BY_LABEL[model.groupBy].toLowerCase()}`}
        >
          <ExitsBySegment model={model} />
        </Panel>
        <Panel title="Tenure at exit" subtitle="Years from hire to last day">
          <TenureAtExit model={model} />
        </Panel>
        <Panel title="Top exit reasons" actions={<DefineTurnoverButton />}>
          <BarList
            onPick={(n) => dr.exits(n, (t) => t.reason === n)}
            items={model.breakdown.termReason.slice(0, 10)}
            colorOf={(n) =>
              CATEGORY_COLOR[
                model.breakdown.termReason.find((r) => r.name === n)
                  ?.category ?? "Other"
              ]
            }
            total={k.terms}
          />
        </Panel>
      </div>
      <Panel
        title="Termination detail"
        subtitle={`${fmtInt(rows.length)} exits, ${p}`}
      >
        <DataTable
          rows={rows}
          columns={termColumns}
          initialSort={{ key: "terminationDate", dir: "desc" }}
          filename={`es-terminations-${model.year}`}
          searchPlaceholder="Search name, role, reason…"
        />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- definitions

export function DefinitionsView({ model }: { model: Model }) {
  const defs: [string, ReactNode][] = [
    [
      "Headcount",
      "Distinct employees in Catalog_HR.Headcount at the snapshot date. Each person counts once, even with several assignments. Excluded: records without a business unit (system accounts) and union-hall records whose job title starts with “Union” (e.g. “Union 1180 Laborers”, the TMI-2 JV records before April 2026). Unlike the original Headcount app, titles that merely contain “Union” (e.g. “PF Salaried Staff Union Employee”) are counted, matching the SuccessFactors headcount report.",
    ],
    [
      "As recorded / With later terms",
      "A snapshot is SuccessFactors’ list of active employees on that day, but termination dates are filled in on it afterwards (e.g. a Nov 24 RIF entered on Dec 7). “With later terms” (default) leaves out people whose termination date, entered afterwards, is on or before the snapshot. Terminations are often processed days late, after final pay and PTO payout, so this is the true headcount. “As recorded” counts everyone the snapshot lists that day and doesn’t change later. The latest snapshot is the same either way; in the roster, such people are marked “entered later”.",
    ],
    [
      "Excl. craft & union",
      "Optional view (toggle in the filter bar) that also removes craft and union classes — Employee Class containing “Craft” or “-Union”, and hire/exit class codes C1–C4, UN and S2 — matching the board deck’s “craft positions not shown”. The default “All employees” view includes them.",
    ],
    [
      "Group by",
      "Charts and tables group either by business-unit segment (WM, D&D, Fed Svcs / Intl, ESNS, Corporate) or by new HR division (PSS, RMS, Corporate) — Headcount.NewHRDivision, NewHireCombined.NewDivsion and Termination.NewDivision.",
    ],
    [
      "Opening headcount",
      "The last snapshot before January 1 of the selected year (or the first available snapshot in that year).",
    ],
    [
      "New hires",
      "Catalog_HR.NewHireCombined records with a hire date in the period. No-starts are excluded: anyone terminated within 5 days of their hire date is removed from both new hires and exits.",
    ],
    [
      "Exits",
      "Catalog_HR.Termination records with a real termination date (placeholder 1999 and far-future dates excluded, as is any reason set to Excluded — by default the “Wrong inactive date” and “Data change” corrections). Several records for the same employee within 5 days count as one exit; the record with a specific reason is kept. The feed records the day after the last day worked; the last day worked is shown.",
    ],
    [
      "Voluntary / Involuntary / Retirement",
      <>
        Set per termination reason code with{" "}
        <b className="text-es-ink">Define turnover by reason</b> (saved for
        everyone, with who changed what). Codes nobody has set use the built-in
        rule: “Vol Term – …”, VPERS, VA → Voluntary; “Invol Term – …”, RIF, IPER
        → Involuntary; reasons mentioning retirement → Retirement; deceased and
        unknown codes → Other. <DefineTurnoverButton className="mt-2" />
      </>,
    ],
    [
      "Employee class",
      "Filter by the raw class code, as in the Terminations app: hires and exits carry the code (C1, S1, FR…); Headcount labels such as “C1-Craft-Union” are reduced to their code, and labels without one (“Employee - US”, “Driver - Canada”) are kept as they are. Class group rolls these codes up into craft/staff/union groups.",
    ],
    [
      "Employee type",
      "Headcount's employment type (US/Canada – Regular, Union, Temporary or Project; Full- or Part-Time). Hires and exits don't carry a type, so each takes the type from the person's most recent headcount snapshot; people never in Headcount show as “(Not in headcount)”.",
    ],
    [
      "Voluntary turnover %",
      "Voluntary exits ÷ average headcount (mean of month-end snapshots, including the opening snapshot), annualized for a partial year (× 12 ÷ months elapsed). Years before 2025 are the figures previously reported to the board, because termination detail in Catalog_HR starts in 2025.",
    ],
    [
      "New-hire retention",
      "Share of hires in the period with no later termination record for the same employee ID.",
    ],
    [
      "Transfers & reclass",
      "Current headcount − opening headcount − hires + exits for each segment: internal moves between divisions (e.g. the early-2026 division realignment) and record corrections. Click the bar to list each person behind it — comparing the opening and closing rosters — with any hire or exit they are also counted in, so double counts stand out.",
    ],
    [
      "Retirement-eligible",
      "Employees aged 55 or older at the snapshot date (from date of birth; dates of birth are never shown).",
    ],
  ];
  const mapping: [string, string][] = [
    ["WM", "WASTE MGMT, Waste Management, CANADA"],
    ["D&D", "D&D, Decommissioning"],
    ["FSI", "FEDERAL SVS, Federal, INTL, NUCLEAR SVS, Nuclear Services"],
    ["ESNS", "ESNS, business units 20000, 21000, 23000, 24000, 27000, 28000"],
    ["Corporate", "CORPORATE, Corporate"],
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel title="Metric definitions">
        <dl className="divide-y divide-separator">
          {defs.map(([t, d]) => (
            <div
              key={t}
              className="grid gap-1 py-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4"
            >
              <dt className="text-sm font-semibold text-es-ink">{t}</dt>
              <dd className="text-sm leading-relaxed text-secondary-foreground">
                {d}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
      <div className="flex flex-col gap-5">
        <Panel
          title="Segment mapping"
          subtitle="Business units from all three views roll up to board segments"
        >
          <ul className="space-y-3 text-sm">
            {mapping.map(([s, bus]) => (
              <li key={s}>
                <div className="font-semibold">
                  <SegmentDot
                    segment={s as (typeof SEGMENTS)[number]}
                    label={GROUP_LABEL[s as (typeof SEGMENTS)[number]]}
                  />
                </div>
                <div className="mt-0.5 pl-4 text-secondary-foreground">
                  {bus}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Data sources">
          <ul className="space-y-2 text-sm text-secondary-foreground">
            <li>
              <b className="text-es-ink">Catalog_HR.Headcount</b> — employee
              snapshots ({formatDate(model.hcTrend[0]?.date)} →{" "}
              {formatDate(model.asOf)})
            </li>
            <li>
              <b className="text-es-ink">Catalog_HR.NewHireCombined</b> — hire
              records
            </li>
            <li>
              <b className="text-es-ink">Catalog_HR.Termination</b> —
              termination records
            </li>
            <li>
              <b className="text-es-ink">Catalog_HR.NewHireTrending</b> — annual
              hires by group, 2019 onward
            </li>
          </ul>
          <p className="mt-3 text-xs text-secondary-foreground">
            Data is read live as the signed-in user, so Incorta row-level
            security applies to every figure.
          </p>
        </Panel>
      </div>
    </div>
  );
}
