import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertCircle } from "lucide-react";

import type { Model } from "@/lib/hr/model";
import {
  PTO_GROUPS,
  buildPtoEmployees,
  ptoGroupOf as groupOfCode,
  summarize,
  type CapStatus,
  type PtoEmployee,
  type PtoGroup,
  type PtoPayload,
} from "@/lib/hr/pto";
import {
  GROUP_BY_LABEL,
  GROUP_COLOR,
  GROUP_SHORT,
  formatDate,
  type GroupKey,
} from "@/lib/hr/shared";

import { fmt1, fmtInt } from "./format";
import { DataTable, type Column } from "./tables";
import { Empty, Kpi, Panel, cx } from "./ui";

const AXIS = { fontSize: 11, fill: "#5b6b77" };
const GRID = "#e8edf2";
const USED_COLOR = "#ED7D31";
const CURRENT_COLOR = "#0078AE";

const fmtH = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n)
    ? "–"
    : n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const fmtHrs = (n: number | null | undefined) =>
  n == null ? "–" : `${fmtInt(Math.round(n))} h`;

const CAP_LABEL: Record<Exclude<CapStatus, null>, string> = {
  over: "Over cap",
  at: "At cap",
  near: "Near cap",
};
const CAP_CLASS: Record<Exclude<CapStatus, null>, string> = {
  over: "bg-[#fdecec] text-[#b4232c]",
  at: "bg-[#fdecec] text-[#b4232c]",
  near: "bg-[#fff4d6] text-[#8a5a00]",
};

function CapBadge({ cap }: { cap: CapStatus }) {
  if (!cap) return null;
  return (
    <span
      className={cx(
        "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
        CAP_CLASS[cap],
      )}
    >
      {CAP_LABEL[cap]}
    </span>
  );
}

type Focus = "all" | "cap" | "none";

export function PtoView({
  model,
  pto,
  loading,
  error,
  onRetry,
}: {
  model: Model;
  pto: PtoPayload | undefined;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  const [group, setGroup] = useState<PtoGroup>("PTO");
  const [focus, setFocus] = useState<Focus>("all");

  const employees = useMemo(
    () => (pto ? buildPtoEmployees(pto, model.roster, group) : []),
    [pto, model.roster, group],
  );
  // People in scope with any time-off record, for the coverage note.
  const withAny = useMemo(
    () => (pto ? buildPtoEmployees(pto, model.roster, "PTO") : []),
    [pto, model.roster],
  );
  const inGroup = useMemo(
    () =>
      employees.filter(
        (e) =>
          e.codes.some((c) => groupOfCode(c.code) === group) &&
          // ADP lists every code for everyone: other types need actual hours.
          (group === "PTO" ||
            Math.abs(e.used) + Math.abs(e.accrued) + Math.abs(e.current) >=
              0.05),
      ),
    [employees, group],
  );
  const s = useMemo(() => summarize(inGroup), [inGroup]);

  const groupsPresent = useMemo(() => {
    if (!pto) return ["PTO"] as PtoGroup[];
    const set = new Set(pto.rows.map((r) => groupOfCode(r.code)));
    return PTO_GROUPS.filter((g) => set.has(g));
  }, [pto]);

  if (error)
    return (
      <div className="flex items-start gap-3 rounded-xl border border-[#ffccc7] bg-[#fff5f5] p-5 text-sm">
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-[#b4232c]" />
        <div>
          <div className="font-semibold text-es-ink">PTO data didn't load</div>
          <p className="mt-1 text-secondary-foreground">{error.message}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 rounded-lg bg-es-blue px-3 py-1.5 font-medium text-white"
          >
            Try again
          </button>
        </div>
      </div>
    );
  if (loading || !pto)
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-border bg-white"
          />
        ))}
      </div>
    );

  const headcount = model.roster.length;
  const isPto = group === "PTO";
  const shown =
    focus === "cap"
      ? inGroup.filter((e) => e.cap)
      : focus === "none"
        ? inGroup.filter((e) => Math.abs(e.used) < 0.05)
        : inGroup;
  const noRecord = headcount - withAny.length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-white px-4 py-2.5 text-sm">
        <span className="font-semibold text-es-ink">Time-off type</span>
        <div className="inline-flex flex-wrap gap-1">
          {groupsPresent.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={group === g}
              onClick={() => {
                setGroup(g);
                if (g !== "PTO" && focus === "cap") setFocus("all");
              }}
              className={cx(
                "h-7 rounded-full border px-3 text-xs font-medium",
                group === g
                  ? "border-es-navy bg-es-navy text-white"
                  : "border-border text-secondary-foreground hover:text-es-ink",
              )}
            >
              {g}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-secondary-foreground">
          {pto.year} PTO year · ADP balances as of {formatDate(pto.asOf)} ·
          Penta (ESNS) entries for {pto.year} · people on the{" "}
          {formatDate(model.endDate)} headcount
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi
          label="Employees with a record"
          value={fmtInt(s.employees)}
          sub={`of ${fmtInt(headcount)} on headcount`}
          hint="Employees in the current filters who have a time-off record of this type in ADP or Penta"
        />
        <Kpi
          label="Current balance"
          value={s.current < 0 ? "Not tracked" : fmtHrs(s.current)}
          accent={CURRENT_COLOR}
          sub={
            s.current < 0
              ? "tracked as hours used, not a balance"
              : `avg ${fmt1(s.avgCurrent)} h per employee`
          }
          hint="Hours available now: ADP available balance; Penta beginning + this year's net hours"
        />
        <Kpi
          label={`Used ${pto.year}`}
          value={fmtHrs(s.used)}
          accent={USED_COLOR}
          sub={
            s.employees
              ? `avg ${fmt1(s.used / s.employees)} h per employee`
              : undefined
          }
        />
        <Kpi
          label={`Accrued ${pto.year}`}
          value={fmtHrs(s.accrued)}
          accent="#54B948"
          sub={`beginning ${fmtHrs(s.beginning)}`}
          hint="ADP: current − beginning + used. Penta: positive hours entered this year"
        />
        {isPto ? (
          <Kpi
            label="At or over cap"
            value={fmtInt(s.atCap)}
            accent="#b4232c"
            sub={`${fmtInt(s.nearCap)} within ${10} h of it`}
            hint="Current PTO compared with the accrual schedule total including carryover (240 / 320 / 400 h by years of service)"
            onClick={() => setFocus(focus === "cap" ? "all" : "cap")}
          />
        ) : (
          <Kpi
            label="With a balance"
            value={fmtInt(s.withBalance)}
            accent="#7030A0"
            sub={`of ${fmtInt(s.employees)} with a record`}
          />
        )}
        <Kpi
          label="Haven't used any"
          value={fmtInt(inGroup.filter((e) => Math.abs(e.used) < 0.05).length)}
          accent="#203864"
          sub={`${fmtHrs(s.planned)} planned (ADP)`}
          onClick={() => setFocus(focus === "none" ? "all" : "none")}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel
          title={`${group} by ${GROUP_BY_LABEL[model.groupBy].toLowerCase()}`}
          subtitle="Average hours per employee with a record"
        >
          <ByGroupChart model={model} list={inGroup} />
        </Panel>
        {isPto ? (
          <Panel
            title="Accrual schedule tiers"
            subtitle="Employees by years of service tier, with average current PTO"
          >
            <TierTable list={inGroup} schedule={pto.schedule} />
          </Panel>
        ) : (
          <Panel title="By code" subtitle="Hours by ADP / Penta code">
            <CodeTable list={inGroup} group={group} pto={pto} />
          </Panel>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel
          title="By HR manager"
          subtitle="From Catalog_HR EmployeeBasics (HRM)"
        >
          <RollupTable
            list={inGroup}
            keyOf={(e) => e.hrm}
            label="HR manager"
            filename={`pto-by-hrm-${pto.year}`}
            showCap={isPto}
          />
        </Panel>
        <Panel
          title="By supervisor"
          subtitle="From Catalog_HR EmployeeBasics (supervisor)"
        >
          <RollupTable
            list={inGroup}
            keyOf={(e) => e.supervisor}
            label="Supervisor"
            filename={`pto-by-supervisor-${pto.year}`}
            showCap={isPto}
          />
        </Panel>
      </div>

      <Panel
        title={`Employee ${group} detail`}
        subtitle={
          focus === "cap"
            ? "At, over or within 10 hours of the accrual cap"
            : focus === "none"
              ? `No ${group} used in ${pto.year}`
              : `${fmtInt(inGroup.length)} employees · click a KPI to focus`
        }
        actions={
          focus !== "all" ? (
            <button
              type="button"
              onClick={() => setFocus("all")}
              className="text-xs font-medium text-es-blue hover:underline"
            >
              Show all
            </button>
          ) : null
        }
      >
        <EmployeeTable
          rows={shown}
          model={model}
          isPto={isPto}
          filename={`pto-${group.toLowerCase().replace(/\s+/g, "-")}-${pto.year}`}
        />
      </Panel>

      <p className="text-xs text-secondary-foreground">
        Sources: Catalog_HR PTO_Balances (ADP time-card balances),
        PTO_ESNS_History (Penta ESNS entries), PTO_Accrual_Schedule and
        EmployeeBasics
        {pto.source === "Penta_Paycode"
          ? " (read from Penta_Paycode until the Catalog_HR copy is in place)"
          : ""}
        . PTO always reflects the latest balances, not the as-of date.{" "}
        {noRecord > 0 &&
          `${fmtInt(noRecord)} people on the headcount have no PTO record in either system (mostly union craft, whose time off is not tracked there).`}
      </p>
    </div>
  );
}

function ByGroupChart({ model, list }: { model: Model; list: PtoEmployee[] }) {
  const data = model.segments
    .map((g) => {
      const rows = list.filter((e) => e.emp?.group === g);
      const n = rows.length;
      return {
        g,
        name: GROUP_SHORT[g],
        n,
        current: n ? rows.reduce((a, e) => a + e.current, 0) / n : 0,
        used: n ? rows.reduce((a, e) => a + e.used, 0) / n : 0,
        cap: rows.filter((e) => e.cap === "at" || e.cap === "over").length,
      };
    })
    .filter((d) => d.n > 0);
  if (!data.length) return <Empty />;
  return (
    <div style={{ height: Math.max(180, data.length * 52) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 0, right: 30, left: 0, bottom: 0 }}
          barCategoryGap="24%"
        >
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} />
          <YAxis
            type="category"
            dataKey="name"
            tick={{ ...AXIS, fill: "#14212b" }}
            tickLine={false}
            axisLine={false}
            width={110}
          />
          <Tooltip
            cursor={{ fill: "rgba(0,120,174,0.05)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as (typeof data)[number];
              return (
                <div className="min-w-44 rounded-lg border border-border bg-white px-3 py-2 text-xs shadow-lg">
                  <div className="mb-1 font-semibold text-es-ink">
                    {p.name} · {fmtInt(p.n)} employees
                  </div>
                  <div className="flex justify-between gap-4">
                    <span>Avg current</span>
                    <b>{fmt1(p.current)} h</b>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span>Avg used</span>
                    <b>{fmt1(p.used)} h</b>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span>At or over cap</span>
                    <b>{fmtInt(p.cap)}</b>
                  </div>
                </div>
              );
            }}
          />
          <Bar
            dataKey="current"
            name="Avg current"
            fill={CURRENT_COLOR}
            radius={[0, 3, 3, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="used"
            name="Avg used"
            fill={USED_COLOR}
            radius={[0, 3, 3, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
      <div className="mt-1 flex gap-4 text-xs text-secondary-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-[2px]"
            style={{ background: CURRENT_COLOR }}
          />
          Avg current balance
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-[2px]"
            style={{ background: USED_COLOR }}
          />
          Avg used this year
        </span>
      </div>
    </div>
  );
}

function TierTable({
  list,
  schedule,
}: {
  list: PtoEmployee[];
  schedule: PtoPayload["schedule"];
}) {
  const rows = useMemo(() => {
    const m = new Map<
      string,
      {
        label: string;
        days: number | null;
        hours: number | null;
        n: number;
        cur: number;
        cap: number;
        order: number;
      }
    >();
    for (const e of list) {
      const t = e.tier;
      const key = t ? `${t.days}|${t.hours}` : "none";
      const row = m.get(key) ?? {
        label: t
          ? t.to == null
            ? `${t.from}+ years`
            : `${t.from}–${t.to} years`
          : "Years of service unknown",
        days: t?.days ?? null,
        hours: t?.hours ?? null,
        n: 0,
        cur: 0,
        cap: 0,
        order: t ? t.from : 999,
      };
      row.n++;
      row.cur += e.current;
      if (e.cap === "at" || e.cap === "over") row.cap++;
      m.set(key, row);
    }
    return [...m.values()].sort((a, b) => a.order - b.order);
  }, [list]);
  if (!rows.length) return <Empty />;
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-[13px]">
        <thead className="bg-[#f6f8fa] text-left text-[11px] uppercase tracking-wider text-secondary-foreground">
          <tr>
            <th className="px-3 py-2.5">Service</th>
            <th className="px-3 py-2.5 text-right">Days / yr</th>
            <th className="px-3 py-2.5 text-right">Yearly hours</th>
            <th className="px-3 py-2.5 text-right">Cap incl. carryover</th>
            <th className="px-3 py-2.5 text-right">Employees</th>
            <th className="px-3 py-2.5 text-right">Avg current</th>
            <th className="px-3 py-2.5 text-right">At cap</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-border">
              <td className="px-3 py-2">{r.label}</td>
              <td className="tabular px-3 py-2 text-right">{r.days ?? "–"}</td>
              <td className="tabular px-3 py-2 text-right">
                {r.days == null ? "–" : fmtInt(r.days * 8)}
              </td>
              <td className="tabular px-3 py-2 text-right">
                {r.hours == null ? "–" : fmtInt(r.hours)}
              </td>
              <td className="tabular px-3 py-2 text-right font-medium">
                {fmtInt(r.n)}
              </td>
              <td className="tabular px-3 py-2 text-right">
                {fmt1(r.n ? r.cur / r.n : null)} h
              </td>
              <td className="tabular px-3 py-2 text-right">{fmtInt(r.cap)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-2 text-[11px] text-secondary-foreground">
        Schedule: {schedule.map((s) => `${s.years}y ${s.days}d`).join(" · ")}.
        Applies to ADP PTO and Penta VACA/VACB.
      </p>
    </div>
  );
}

function CodeTable({
  list,
  group,
  pto,
}: {
  list: PtoEmployee[];
  group: PtoGroup;
  pto: PtoPayload;
}) {
  const names = new Map(
    pto.types.map((t) => [`${t.source}:${t.code}`, t.name]),
  );
  const m = new Map<
    string,
    { label: string; n: number; used: number; current: number; accrued: number }
  >();
  for (const e of list)
    for (const c of e.codes) {
      if (groupOfCode(c.code) !== group) continue;
      const k = `${c.source}:${c.code}`;
      const r = m.get(k) ?? {
        label: `${c.source} · ${names.get(k) ?? c.code}${names.get(k) && names.get(k) !== c.code ? ` (${c.code})` : ""}`,
        n: 0,
        used: 0,
        current: 0,
        accrued: 0,
      };
      r.n++;
      r.used += c.used;
      r.current += c.current;
      r.accrued += c.accrued;
      m.set(k, r);
    }
  const rows = [...m.values()].sort((a, b) => b.n - a.n);
  if (!rows.length) return <Empty />;
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-[13px]">
        <thead className="bg-[#f6f8fa] text-left text-[11px] uppercase tracking-wider text-secondary-foreground">
          <tr>
            <th className="px-3 py-2.5">Code</th>
            <th className="px-3 py-2.5 text-right">Employees</th>
            <th className="px-3 py-2.5 text-right">Accrued</th>
            <th className="px-3 py-2.5 text-right">Used</th>
            <th className="px-3 py-2.5 text-right">Current</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-border">
              <td className="px-3 py-2">{r.label}</td>
              <td className="tabular px-3 py-2 text-right">{fmtInt(r.n)}</td>
              <td className="tabular px-3 py-2 text-right">
                {fmtH(r.accrued)}
              </td>
              <td className="tabular px-3 py-2 text-right">{fmtH(r.used)}</td>
              <td className="tabular px-3 py-2 text-right">
                {fmtH(r.current)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Rollup {
  name: string;
  n: number;
  current: number;
  used: number;
  avg: number;
  cap: number;
  none: number;
}

function RollupTable({
  list,
  keyOf,
  label,
  filename,
  showCap,
}: {
  list: PtoEmployee[];
  keyOf: (e: PtoEmployee) => string | null;
  label: string;
  filename: string;
  showCap: boolean;
}) {
  const rows = useMemo(() => {
    const m = new Map<string, Rollup>();
    for (const e of list) {
      const k = keyOf(e) ?? "(Not in EmployeeBasics)";
      const r = m.get(k) ?? {
        name: k,
        n: 0,
        current: 0,
        used: 0,
        avg: 0,
        cap: 0,
        none: 0,
      };
      r.n++;
      r.current += e.current;
      r.used += e.used;
      if (e.cap === "at" || e.cap === "over") r.cap++;
      if (Math.abs(e.used) < 0.05) r.none++;
      m.set(k, r);
    }
    return [...m.values()].map((r) => ({ ...r, avg: r.current / r.n }));
  }, [list, keyOf]);
  const columns: Column<Rollup>[] = [
    { key: "name", label, value: (r) => r.name },
    { key: "n", label: "Employees", value: (r) => r.n, align: "right" },
    {
      key: "current",
      label: "Current h",
      value: (r) => Math.round(r.current * 10) / 10,
      render: (r) => fmtH(r.current),
      align: "right",
    },
    {
      key: "avg",
      label: "Avg current",
      value: (r) => Math.round(r.avg * 10) / 10,
      render: (r) => fmtH(r.avg),
      align: "right",
    },
    {
      key: "used",
      label: "Used h",
      value: (r) => Math.round(r.used * 10) / 10,
      render: (r) => fmtH(r.used),
      align: "right",
    },
    ...(showCap
      ? [
          {
            key: "cap",
            label: "At cap",
            value: (r: Rollup) => r.cap,
            align: "right" as const,
          },
        ]
      : []),
    { key: "none", label: "None used", value: (r) => r.none, align: "right" },
  ];
  return (
    <DataTable
      rows={rows}
      columns={columns}
      initialSort={{ key: "n", dir: "desc" }}
      filename={filename}
      pageSize={8}
      searchPlaceholder={`Search ${label.toLowerCase()}…`}
    />
  );
}

function EmployeeTable({
  rows,
  model,
  isPto,
  filename,
}: {
  rows: PtoEmployee[];
  model: Model;
  isPto: boolean;
  filename: string;
}) {
  const columns: Column<PtoEmployee>[] = [
    {
      key: "name",
      label: "Employee",
      value: (r) => r.name,
      render: (r) => (
        <div>
          <div className="font-medium text-es-ink">{r.name}</div>
          <div className="text-[11px] text-secondary-foreground">
            {r.id} · {r.sources.join(" + ")}
          </div>
        </div>
      ),
    },
    {
      key: "group",
      label: GROUP_BY_LABEL[model.groupBy],
      value: (r) => (r.emp ? GROUP_SHORT[r.emp.group as GroupKey] : ""),
      render: (r) =>
        r.emp ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ background: GROUP_COLOR[r.emp.group as GroupKey] }}
            />
            {GROUP_SHORT[r.emp.group as GroupKey]}
          </span>
        ) : (
          "–"
        ),
    },
    { key: "title", label: "Job title", value: (r) => r.emp?.title ?? "" },
    { key: "dept", label: "Department", value: (r) => r.emp?.department ?? "" },
    {
      key: "supervisor",
      label: "Supervisor",
      value: (r) => r.supervisor ?? "",
    },
    { key: "hrm", label: "HR manager", value: (r) => r.hrm ?? "" },
    {
      key: "email",
      label: "Email",
      value: (r) => r.email ?? "",
      render: (r) =>
        r.email ? (
          <a
            href={`mailto:${r.email}`}
            className="text-es-blue hover:underline"
          >
            {r.email}
          </a>
        ) : (
          ""
        ),
    },
    {
      key: "years",
      label: "Service yrs",
      value: (r) => r.years,
      align: "right",
    },
    ...(isPto
      ? [
          {
            key: "yearly",
            label: "Yearly h",
            value: (r: PtoEmployee) => r.yearlyHours,
            align: "right" as const,
          },
          {
            key: "capHours",
            label: "Cap h",
            value: (r: PtoEmployee) => r.tier?.hours ?? null,
            align: "right" as const,
          },
        ]
      : []),
    {
      key: "beginning",
      label: "Beginning",
      value: (r) => round1(r.beginning),
      align: "right",
    },
    {
      key: "accrued",
      label: "Accrued",
      value: (r) => round1(r.accrued),
      align: "right",
    },
    {
      key: "used",
      label: "Used",
      value: (r) => round1(r.used),
      align: "right",
    },
    {
      key: "current",
      label: "Current",
      value: (r) => round1(r.current),
      render: (r) => <b className="tabular">{fmtH(r.current)}</b>,
      align: "right",
    },
    {
      key: "planned",
      label: "Planned",
      value: (r) => round1(r.planned),
      align: "right",
    },
    ...(isPto
      ? [
          {
            key: "cap",
            label: "Cap status",
            value: (r: PtoEmployee) => (r.cap ? CAP_LABEL[r.cap] : ""),
            render: (r: PtoEmployee) => <CapBadge cap={r.cap} />,
          },
        ]
      : []),
  ];
  return (
    <DataTable
      rows={rows}
      columns={columns}
      initialSort={{ key: "current", dir: "desc" }}
      filename={filename}
      pageSize={20}
      searchPlaceholder="Search name, ID, supervisor, HRM…"
    />
  );
}

const round1 = (n: number) => Math.round(n * 10) / 10;
