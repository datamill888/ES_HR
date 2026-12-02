import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { Model } from "@/lib/hr/model";
import {
  BOARD_REPORTED_VOL_TURNOVER,
  CATEGORIES,
  CATEGORY_COLOR,
  HISTORY_GROUP_SEGMENT,
  GROUP_COLOR,
  GROUP_SHORT,
  SEGMENTS,
  VOL_TURNOVER_THRESHOLD,
  formatDate,
  monthLabel,
  tenureBand,
  yearsBetween,
  type GroupKey,
  type HireHistoryRow,
  type Segment,
} from "@/lib/hr/shared";

import { useDrill } from "./drill-context";
import { fmtInt, fmtPct, fmtSigned } from "./format";
import { Empty, Legend } from "./ui";

const AXIS = { fontSize: 11, fill: "#5b6b77" };
/** Row behind a clicked bar (recharts passes it as `payload`). */
const rowOf = (d: unknown) =>
  ((d as { payload?: Record<string, unknown> } | null)?.payload ??
    {}) as Record<string, unknown>;
const CLICK = { cursor: "pointer" } as const;
const GRID = "#e8edf2";

function TipBox({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string; color?: string }[];
}) {
  return (
    <div className="min-w-44 rounded-lg border border-border bg-white px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-semibold text-es-ink">{title}</div>
      {rows.map((r) => (
        <div
          key={r.label}
          className="flex items-center justify-between gap-4 py-0.5"
        >
          <span className="inline-flex items-center gap-1.5 text-secondary-foreground">
            {r.color && (
              <span
                className="size-2 rounded-[2px]"
                style={{ background: r.color }}
              />
            )}
            {r.label}
          </span>
          <span className="tabular font-medium text-es-ink">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- bridge

/**
 * Opening headcount → terminations → new hires → transfers/other → current
 * headcount, stacked by segment — the board's "Hiring Activity" view.
 */
export function HeadcountBridge({ model }: { model: Model }) {
  const drill = useDrill();
  const segs = model.segments;
  const start = model.bridge.reduce((a, b) => a + b.start, 0);
  const terms = model.bridge.reduce((a, b) => a + b.terms, 0);
  const hires = model.bridge.reduce((a, b) => a + b.hires, 0);
  const other = model.bridge.reduce((a, b) => a + b.other, 0);
  const end = model.bridge.reduce((a, b) => a + b.end, 0);
  if (!start && !end) return <Empty />;

  const afterTerms = start - terms;
  const afterHires = afterTerms + hires;
  const by = (k: "start" | "terms" | "hires" | "end") =>
    Object.fromEntries(model.bridge.map((b) => [b.segment, b[k]])) as Record<
      Segment,
      number
    >;

  const cap = Math.max(start, end) * 0.001;
  const rows = [
    {
      kind: "start",
      name: `Opening\n${formatDate(model.startDate)}`,
      base: 0,
      ...by("start"),
      label: fmtInt(start),
    },
    {
      kind: "terms",
      name: "Terminations",
      base: afterTerms,
      ...by("terms"),
      label: fmtSigned(-terms),
    },
    {
      kind: "hires",
      name: "New hires",
      base: afterTerms,
      ...by("hires"),
      label: fmtSigned(hires),
    },
    {
      kind: "other",
      name: "Transfers &\nreclass",
      base: Math.min(afterHires, afterHires + other),
      Other: Math.abs(other),
      label: fmtSigned(other),
    },
    {
      kind: "end",
      name: `Current\n${formatDate(model.endDate)}`,
      base: 0,
      ...by("end"),
      label: fmtInt(end),
    },
  ];
  const data = rows.map((r) => ({ ...r, cap }));
  const open = (kind: string, g: GroupKey | null) => {
    const name = g ? GROUP_SHORT[g] : "All";
    const inG = (r: { group: GroupKey }) => !g || r.group === g;
    if (kind === "terms")
      drill({
        kind: "exits",
        title: `Terminations · ${name}`,
        subtitle: `${formatDate(model.periodStart)} – ${formatDate(model.periodEnd)}`,
        rows: model.terms.filter(inG),
      });
    else if (kind === "hires")
      drill({
        kind: "hires",
        title: `New hires · ${name}`,
        subtitle: `${formatDate(model.periodStart)} – ${formatDate(model.periodEnd)}`,
        rows: model.hires.filter(inG),
      });
    else if (kind === "end")
      drill({
        kind: "employees",
        title: `Current headcount · ${name}`,
        subtitle: `Snapshot ${formatDate(model.endDate)}`,
        rows: model.roster.filter(inG),
      });
    else if (kind === "start")
      drill({
        kind: "note",
        title: `Opening headcount · ${name}`,
        text: `Opening headcount comes from the ${formatDate(model.startDate)} snapshot totals (${fmtInt(g ? (model.bridge.find((b) => b.segment === g)?.start ?? 0) : start)}). Employee-level detail is kept for the current snapshot: click the Current column, or set "As of" to ${formatDate(model.startDate)} to list who was employed then.`,
      });
    else
      drill({
        kind: "note",
        title: "Transfers & reclassifications",
        text: `Net ${fmtSigned(other)}: the change in headcount not explained by hires and exits — people moving between ${model.groupBy === "division" ? "divisions" : "business units"}, class changes and record corrections between the ${formatDate(model.startDate)} and ${formatDate(model.endDate)} snapshots.`,
      });
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="h-[340px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 24, right: 8, left: 0, bottom: 8 }}
            barCategoryGap="22%"
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={{ stroke: GRID }}
              interval={0}
              height={40}
              tick={(props) => {
                const { x, y, payload } = props as {
                  x: number;
                  y: number;
                  payload: { value: string };
                };
                const lines = String(payload.value).split("\n");
                return (
                  <text
                    x={x}
                    y={y + 12}
                    textAnchor="middle"
                    fontSize={11}
                    fill="#5b6b77"
                  >
                    {lines.map((l, i) => (
                      <tspan
                        key={i}
                        x={x}
                        dy={i ? 13 : 0}
                        fontWeight={i ? 400 : 600}
                      >
                        {l}
                      </tspan>
                    ))}
                  </text>
                );
              }}
            />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(v) => fmtInt(v)}
            />
            <Tooltip
              cursor={{ fill: "rgba(0,120,174,0.05)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as Record<
                  string,
                  number | string
                >;
                const rows = [...segs, "Other" as Segment]
                  .filter(
                    (s) =>
                      typeof row[s] === "number" && (row[s] as number) !== 0,
                  )
                  .map((s) => ({
                    label:
                      s === "Other"
                        ? "Net transfers / reclass"
                        : GROUP_SHORT[s],
                    value: fmtInt(row[s] as number),
                    color: GROUP_COLOR[s],
                  }));
                return (
                  <TipBox
                    title={String(label).replace("\n", " ")}
                    rows={rows}
                  />
                );
              }}
            />
            <Bar
              dataKey="base"
              stackId="b"
              fill="transparent"
              isAnimationActive={false}
            />
            {segs.map((s) => (
              <Bar
                key={s}
                dataKey={s}
                stackId="b"
                fill={GROUP_COLOR[s]}
                isAnimationActive={false}
                style={CLICK}
                onClick={(d) => open(String(rowOf(d).kind), s)}
              >
                <LabelList
                  dataKey={s}
                  position="center"
                  content={(p) => {
                    const { x, y, width, height, value } = p as {
                      x: number;
                      y: number;
                      width: number;
                      height: number;
                      value: number;
                    };
                    if (!value || height < 15) return null;
                    return (
                      <text
                        x={x + width / 2}
                        y={y + height / 2 + 4}
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight={600}
                        fill="#fff"
                        pointerEvents="none"
                      >
                        {fmtInt(value)}
                      </text>
                    );
                  }}
                />
              </Bar>
            ))}
            <Bar
              dataKey="Other"
              stackId="b"
              fill={GROUP_COLOR.Other}
              isAnimationActive={false}
              style={CLICK}
              onClick={() => open("other", null)}
            />
            {/* A hair-thin transparent cap on every column carries its total label. */}
            <Bar
              dataKey="cap"
              stackId="b"
              fill="transparent"
              isAnimationActive={false}
              style={CLICK}
              onClick={(d) => open(String(rowOf(d).kind), null)}
            >
              <LabelList
                dataKey="label"
                position="top"
                offset={6}
                style={{ fontSize: 13, fontWeight: 700, fill: "#14212b" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={[
          ...segs.map((s) => ({
            label: GROUP_SHORT[s],
            color: GROUP_COLOR[s],
          })),
          { label: "Net transfers / reclass", color: GROUP_COLOR.Other },
        ]}
      />
    </div>
  );
}

// ---------------------------------------------------------------- turnover

export function TurnoverTrend({
  model,
  showReported = true,
}: {
  model: Model;
  showReported?: boolean;
}) {
  const live = new Map(
    model.turnoverByYear.map((t) => [t.year.slice(0, 4), t]),
  );
  const years = [
    ...new Set([
      ...(showReported ? Object.keys(BOARD_REPORTED_VOL_TURNOVER) : []),
      ...live.keys(),
    ]),
  ].sort();
  const data = years.map((y) => {
    const l = live.get(y);
    return {
      year: l?.partial ? `${y} YTD` : y,
      reported: showReported ? (BOARD_REPORTED_VOL_TURNOVER[y] ?? null) : null,
      live: l?.voluntary ?? null,
      total: l?.total ?? null,
    };
  });
  if (!data.length) return <Empty />;
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 22, right: 20, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="year"
              tick={AXIS}
              tickLine={false}
              axisLine={{ stroke: GRID }}
            />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={44}
              domain={[0, (max: number) => Math.max(14, Math.ceil(max + 2))]}
              tickFormatter={(v) => `${v}%`}
            />
            <ReferenceLine
              y={VOL_TURNOVER_THRESHOLD}
              stroke="#b4232c"
              strokeDasharray="4 4"
              label={{
                value: `${VOL_TURNOVER_THRESHOLD}% threshold`,
                position: "insideTopRight",
                fontSize: 10,
                fill: "#b4232c",
              }}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                const rows = [];
                if (p.reported != null)
                  rows.push({
                    label: "Board-reported",
                    value: fmtPct(p.reported, 2),
                    color: "#8796a3",
                  });
                if (p.live != null)
                  rows.push({
                    label: "Voluntary (live)",
                    value: fmtPct(p.live, 2),
                    color: "#0078AE",
                  });
                if (p.total != null)
                  rows.push({
                    label: "All exits (live)",
                    value: fmtPct(p.total, 1),
                    color: "#54B948",
                  });
                return <TipBox title={String(label)} rows={rows} />;
              }}
            />
            {showReported && (
              <Line
                type="monotone"
                dataKey="reported"
                stroke="#8796a3"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={{ r: 3, fill: "#8796a3" }}
                connectNulls
                isAnimationActive={false}
              >
                <LabelList
                  dataKey="reported"
                  position="top"
                  formatter={(v: unknown) =>
                    v == null ? "" : `${Number(v).toFixed(2)}%`
                  }
                  style={{ fontSize: 10, fill: "#5b6b77" }}
                />
              </Line>
            )}
            <Line
              type="monotone"
              dataKey="live"
              stroke="#0078AE"
              strokeWidth={3}
              dot={{ r: 5, fill: "#0078AE", stroke: "#fff", strokeWidth: 2 }}
              connectNulls
              isAnimationActive={false}
            >
              <LabelList
                dataKey="live"
                position="bottom"
                offset={10}
                formatter={(v: unknown) =>
                  v == null ? "" : `${Number(v).toFixed(2)}%`
                }
                style={{ fontSize: 11, fontWeight: 700, fill: "#0078AE" }}
              />
            </Line>
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={[
          ...(showReported
            ? [
                {
                  label: "Board-reported (prior decks)",
                  color: "#8796a3",
                  dashed: true,
                },
              ]
            : []),
          { label: "Live from Catalog_HR (annualized)", color: "#0078AE" },
          {
            label: `${VOL_TURNOVER_THRESHOLD}% threshold`,
            color: "#b4232c",
            dashed: true,
          },
        ]}
      />
    </div>
  );
}

// ---------------------------------------------------------------- monthly flow

export function MonthlyFlow({ model }: { model: Model }) {
  const drill = useDrill();
  if (!model.monthly.length) return <Empty />;
  const data = model.monthly.map((m) => ({
    ...m,
    label: monthLabel(m.month),
    termsNeg: -m.terms,
  }));
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 16, right: 8, left: 0, bottom: 0 }}
            stackOffset="sign"
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="label"
              tick={AXIS}
              tickLine={false}
              axisLine={{ stroke: GRID }}
            />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={40}
              tickFormatter={(v) => fmtInt(Math.abs(v))}
            />
            <ReferenceLine y={0} stroke="#9aa8b3" />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                return (
                  <TipBox
                    title={String(label)}
                    rows={[
                      {
                        label: "New hires",
                        value: fmtInt(p.hires),
                        color: "#54B948",
                      },
                      {
                        label: "Terminations",
                        value: fmtInt(p.terms),
                        color: "#203864",
                      },
                      { label: "Net", value: fmtSigned(p.net) },
                    ]}
                  />
                );
              }}
            />
            <Bar
              dataKey="hires"
              stackId="f"
              fill="#54B948"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
              style={CLICK}
              onClick={(d) => {
                const m = String(rowOf(d).month);
                drill({
                  kind: "hires",
                  title: `New hires · ${monthLabel(m)}`,
                  rows: model.hires.filter((h) => h.hireDate.startsWith(m)),
                });
              }}
            />
            <Bar
              dataKey="termsNeg"
              stackId="f"
              fill="#203864"
              radius={[0, 0, 3, 3]}
              isAnimationActive={false}
              style={CLICK}
              onClick={(d) => {
                const m = String(rowOf(d).month);
                drill({
                  kind: "exits",
                  title: `Terminations · ${monthLabel(m)}`,
                  rows: model.terms.filter((t) =>
                    t.terminationDate.startsWith(m),
                  ),
                });
              }}
            />
            <Line
              type="monotone"
              dataKey="net"
              stroke="#0078AE"
              strokeWidth={2.5}
              dot={{ r: 3 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={[
          { label: "New hires", color: "#54B948" },
          { label: "Terminations", color: "#203864" },
          { label: "Net change", color: "#0078AE" },
        ]}
      />
    </div>
  );
}

// ---------------------------------------------------------------- headcount trend

export function HeadcountTrend({ model }: { model: Model }) {
  const drill = useDrill();
  if (!model.hcTrend.length) return <Empty />;
  const data = model.hcTrend.map((p) => ({ ...p, label: formatDate(p.date) }));
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
            style={CLICK}
            onClick={(st) => {
              const date = String(st?.activeLabel ?? "");
              const p = data.find((x) => x.date === date);
              if (!p) return;
              if (date === model.endDate)
                drill({
                  kind: "employees",
                  title: `Headcount · ${formatDate(date)}`,
                  rows: model.roster,
                });
              else
                drill({
                  kind: "note",
                  title: `Headcount · ${formatDate(date)} · ${fmtInt(p.total)}`,
                  text: `${model.segments
                    .map((s) => `${GROUP_SHORT[s]} ${fmtInt(p[s] ?? 0)}`)
                    .join(
                      " · ",
                    )}. To list the employees on this date, set "As of" to ${formatDate(date)}.`,
                });
            }}
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="date"
              tick={AXIS}
              tickLine={false}
              axisLine={{ stroke: GRID }}
              tickFormatter={(d: string) => monthLabel(d.slice(0, 7))}
              minTickGap={16}
            />
            <YAxis
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(v) => fmtInt(v)}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                return (
                  <TipBox
                    title={`${p.label} · ${fmtInt(p.total)}`}
                    rows={[...model.segments].reverse().map((s) => ({
                      label: GROUP_SHORT[s],
                      value: fmtInt(p[s] ?? 0),
                      color: GROUP_COLOR[s],
                    }))}
                  />
                );
              }}
            />
            {model.segments.map((s) => (
              <Area
                key={s}
                type="monotone"
                dataKey={s}
                stackId="hc"
                stroke={GROUP_COLOR[s]}
                fill={GROUP_COLOR[s]}
                fillOpacity={0.85}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={model.segments.map((s) => ({
          label: GROUP_SHORT[s],
          color: GROUP_COLOR[s],
        }))}
      />
    </div>
  );
}

// ---------------------------------------------------------------- hiring history

export function HireHistory({
  history,
  segments,
}: {
  history: HireHistoryRow[];
  segments: Segment[];
}) {
  const segs = SEGMENTS.filter((s) => segments.includes(s));
  const years = [
    ...new Set(history.flatMap((h) => Object.keys(h.years))),
  ].sort();
  const data = years.map((y) => {
    const row: Record<string, number | string> = { year: y, total: 0 };
    for (const h of history) {
      const seg = HISTORY_GROUP_SEGMENT[h.group];
      if (!seg || !segs.includes(seg as (typeof SEGMENTS)[number])) continue;
      row[seg] = ((row[seg] as number) ?? 0) + (h.years[y] ?? 0);
      row.total = (row.total as number) + (h.years[y] ?? 0);
    }
    return row;
  });
  if (!data.length) return <Empty>Hiring history is not available.</Empty>;
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 22, right: 8, left: 0, bottom: 0 }}
            barCategoryGap="25%"
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="year"
              tick={AXIS}
              tickLine={false}
              axisLine={{ stroke: GRID }}
            />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
            <Tooltip
              cursor={{ fill: "rgba(0,120,174,0.05)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as Record<string, number>;
                return (
                  <TipBox
                    title={`${label} · ${fmtInt(p.total)} hires`}
                    rows={[...segs].reverse().map((s) => ({
                      label: GROUP_SHORT[s],
                      value: fmtInt(p[s] ?? 0),
                      color: GROUP_COLOR[s],
                    }))}
                  />
                );
              }}
            />
            {segs.map((s) => (
              <Bar
                key={s}
                dataKey={s}
                stackId="h"
                fill={GROUP_COLOR[s]}
                isAnimationActive={false}
              ></Bar>
            ))}
            <Bar
              dataKey={() => 0.01}
              stackId="h"
              fill="transparent"
              isAnimationActive={false}
            >
              <LabelList
                dataKey="total"
                position="top"
                style={{ fontSize: 11, fontWeight: 700, fill: "#14212b" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={segs.map((s) => ({
          label: GROUP_SHORT[s],
          color: GROUP_COLOR[s],
        }))}
      />
    </div>
  );
}

// ---------------------------------------------------------------- category / segment stacks

export function TermsByMonth({ model }: { model: Model }) {
  const drill = useDrill();
  if (!model.monthly.length) return <Empty />;
  const data = model.monthly.map((m) => ({ ...m, label: monthLabel(m.month) }));
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 22, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="label"
              tick={AXIS}
              tickLine={false}
              axisLine={{ stroke: GRID }}
            />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
            <Tooltip
              cursor={{ fill: "rgba(0,120,174,0.05)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                return (
                  <TipBox
                    title={`${label} · ${fmtInt(p.terms)} exits`}
                    rows={CATEGORIES.map((c) => ({
                      label: c,
                      value: fmtInt(p[c]),
                      color: CATEGORY_COLOR[c],
                    }))}
                  />
                );
              }}
            />
            {CATEGORIES.map((c) => (
              <Bar
                key={c}
                dataKey={c}
                stackId="t"
                fill={CATEGORY_COLOR[c]}
                isAnimationActive={false}
                style={CLICK}
                onClick={(d) => {
                  const m = String(rowOf(d).month);
                  drill({
                    kind: "exits",
                    title: `${c} exits · ${monthLabel(m)}`,
                    rows: model.terms.filter(
                      (t) =>
                        t.category === c && t.terminationDate.startsWith(m),
                    ),
                  });
                }}
              ></Bar>
            ))}
            <Bar
              dataKey={() => 0.01}
              stackId="t"
              fill="transparent"
              isAnimationActive={false}
            >
              <LabelList
                dataKey="terms"
                position="top"
                style={{ fontSize: 11, fontWeight: 700, fill: "#14212b" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={CATEGORIES.map((c) => ({ label: c, color: CATEGORY_COLOR[c] }))}
      />
    </div>
  );
}

export function HiresBySegmentMonth({ model }: { model: Model }) {
  const drill = useDrill();
  if (!model.monthly.length) return <Empty />;
  const rows = model.monthly.map((m) => {
    const row: Record<string, number | string> = {
      label: monthLabel(m.month),
      month: m.month,
      total: 0,
    };
    for (const s of model.segments) row[s] = 0;
    return row;
  });
  const idx = new Map(model.monthly.map((m, i) => [m.month, i]));
  for (const h of model.hires) {
    const i = idx.get(h.hireDate.slice(0, 7));
    if (i == null) continue;
    const seg = model.segments.includes(h.group) ? h.group : null;
    if (!seg) continue;
    rows[i][seg] = (rows[i][seg] as number) + 1;
    rows[i].total = (rows[i].total as number) + 1;
  }
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            margin={{ top: 22, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="label"
              tick={AXIS}
              tickLine={false}
              axisLine={{ stroke: GRID }}
            />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
            <Tooltip
              cursor={{ fill: "rgba(0,120,174,0.05)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as Record<string, number>;
                return (
                  <TipBox
                    title={`${label} · ${fmtInt(p.total)} hires`}
                    rows={[...model.segments].reverse().map((s) => ({
                      label: GROUP_SHORT[s],
                      value: fmtInt(p[s]),
                      color: GROUP_COLOR[s],
                    }))}
                  />
                );
              }}
            />
            {model.segments.map((s) => (
              <Bar
                key={s}
                dataKey={s}
                stackId="h"
                fill={GROUP_COLOR[s]}
                isAnimationActive={false}
                style={CLICK}
                onClick={(d) => {
                  const m = String(rowOf(d).month);
                  drill({
                    kind: "hires",
                    title: `New hires · ${GROUP_SHORT[s]} · ${monthLabel(m)}`,
                    rows: model.hires.filter(
                      (h) => h.group === s && h.hireDate.startsWith(m),
                    ),
                  });
                }}
              ></Bar>
            ))}
            <Bar
              dataKey={() => 0.01}
              stackId="h"
              fill="transparent"
              isAnimationActive={false}
            >
              <LabelList
                dataKey="total"
                position="top"
                style={{ fontSize: 11, fontWeight: 700, fill: "#14212b" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={model.segments.map((s) => ({
          label: GROUP_SHORT[s],
          color: GROUP_COLOR[s],
        }))}
      />
    </div>
  );
}

/** Horizontal 100%-style stacked bars of exits by segment and category. */
export function ExitsBySegment({ model }: { model: Model }) {
  const drill = useDrill();
  const data = model.breakdown.termSegment
    .filter((r) => r.total > 0)
    .map((r) => ({ ...r, name: GROUP_SHORT[r.segment] }));
  if (!data.length) return <Empty />;
  return (
    <div className="flex h-full flex-col gap-3">
      <div style={{ height: Math.max(160, data.length * 46) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 0, right: 40, left: 0, bottom: 0 }}
            barCategoryGap="28%"
          >
            <CartesianGrid horizontal={false} stroke={GRID} />
            <XAxis
              type="number"
              tick={AXIS}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ ...AXIS, fill: "#14212b" }}
              tickLine={false}
              axisLine={false}
              width={100}
            />
            <Tooltip
              cursor={{ fill: "rgba(0,120,174,0.05)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                return (
                  <TipBox
                    title={`${label} · ${fmtInt(p.total)} exits`}
                    rows={CATEGORIES.map((c) => ({
                      label: c,
                      value: fmtInt(p[c]),
                      color: CATEGORY_COLOR[c],
                    }))}
                  />
                );
              }}
            />
            {CATEGORIES.map((c) => (
              <Bar
                key={c}
                dataKey={c}
                stackId="s"
                fill={CATEGORY_COLOR[c]}
                isAnimationActive={false}
                style={CLICK}
                onClick={(d) => {
                  const g = rowOf(d).segment as GroupKey;
                  drill({
                    kind: "exits",
                    title: `${c} exits · ${GROUP_SHORT[g]}`,
                    rows: model.terms.filter(
                      (t) => t.group === g && t.category === c,
                    ),
                  });
                }}
              ></Bar>
            ))}
            <Bar
              dataKey={() => 0.01}
              stackId="s"
              fill="transparent"
              isAnimationActive={false}
            >
              <LabelList
                dataKey="total"
                position="right"
                style={{ fontSize: 11, fontWeight: 700, fill: "#14212b" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={CATEGORIES.map((c) => ({ label: c, color: CATEGORY_COLOR[c] }))}
      />
    </div>
  );
}

export function TenureAtExit({ model }: { model: Model }) {
  const drill = useDrill();
  const data = model.breakdown.termTenure;
  if (!data.some((d) => d.value)) return <Empty />;
  return (
    <div className="h-[240px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 22, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="name"
            tick={AXIS}
            tickLine={false}
            axisLine={{ stroke: GRID }}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
          <Tooltip
            cursor={{ fill: "rgba(0,120,174,0.05)" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as (typeof data)[number];
              return (
                <TipBox
                  title={`Tenure ${label} · ${fmtInt(p.value)}`}
                  rows={CATEGORIES.map((c) => ({
                    label: c,
                    value: fmtInt(p[c]),
                    color: CATEGORY_COLOR[c],
                  }))}
                />
              );
            }}
          />
          {CATEGORIES.map((c) => (
            <Bar
              key={c}
              dataKey={c}
              stackId="t"
              fill={CATEGORY_COLOR[c]}
              isAnimationActive={false}
              style={CLICK}
              onClick={(d) => {
                const band = String(rowOf(d).name);
                drill({
                  kind: "exits",
                  title: `${c} exits · tenure ${band}`,
                  rows: model.terms.filter(
                    (t) =>
                      t.category === c &&
                      tenureBand(
                        yearsBetween(t.hireDate, t.terminationDate),
                      ) === band,
                  ),
                });
              }}
            ></Bar>
          ))}
          <Bar
            dataKey={() => 0.01}
            stackId="t"
            fill="transparent"
            isAnimationActive={false}
          >
            <LabelList
              dataKey="value"
              position="top"
              style={{ fontSize: 11, fontWeight: 700, fill: "#14212b" }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Vertical distribution bars (tenure, age). Highlighted bands draw in brand green. */
export function Distribution({
  data,
  highlight = [],
  color = "#0078AE",
  onPick,
}: {
  onPick?: (name: string) => void;
  data: { name: string; value: number }[];
  highlight?: string[];
  color?: string;
}) {
  const total = data.reduce((a, d) => a + d.value, 0);
  if (!total) return <Empty />;
  return (
    <div className="h-[220px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 22, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="name"
            tick={AXIS}
            tickLine={false}
            axisLine={{ stroke: GRID }}
            interval={0}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
          <Tooltip
            cursor={{ fill: "rgba(0,120,174,0.05)" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const v = Number(payload[0].value);
              return (
                <TipBox
                  title={String(label)}
                  rows={[
                    {
                      label: "Employees",
                      value: `${fmtInt(v)} (${((v / total) * 100).toFixed(1)}%)`,
                    },
                  ]}
                />
              );
            }}
          />
          <Bar
            dataKey="value"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
            style={onPick ? CLICK : undefined}
            onClick={onPick ? (d) => onPick(String(rowOf(d).name)) : undefined}
          >
            {data.map((d) => (
              <Cell
                key={d.name}
                fill={highlight.includes(d.name) ? "#54B948" : color}
              />
            ))}
            <LabelList
              dataKey="value"
              position="top"
              formatter={(v: unknown) =>
                `${((Number(v) / total) * 100).toFixed(0)}%`
              }
              style={{ fontSize: 10, fontWeight: 600, fill: "#5b6b77" }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SegmentDonut({ model }: { model: Model }) {
  const drill = useDrill();
  const pick = (g: GroupKey) =>
    drill({
      kind: "employees",
      title: `Headcount · ${GROUP_SHORT[g]}`,
      subtitle: `Snapshot ${formatDate(model.endDate)}`,
      rows: model.roster.filter((r) => r.group === g),
    });
  const data = model.hcBySegment
    .filter((s) => s.hc > 0)
    .map((s) => ({ name: s.segment, value: s.hc }));
  const total = data.reduce((a, d) => a + d.value, 0);
  if (!total) return <Empty />;
  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-4">
      <div className="relative h-[180px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius={56}
              outerRadius={84}
              paddingAngle={1.5}
              stroke="none"
              isAnimationActive={false}
              style={CLICK}
              onClick={(d) => pick(String(rowOf(d).name) as GroupKey)}
            >
              {data.map((d) => (
                <Cell key={d.name} fill={GROUP_COLOR[d.name]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div className="tabular text-2xl font-semibold text-es-ink">
            {fmtInt(total)}
          </div>
          <div className="text-[11px] uppercase tracking-wider text-secondary-foreground">
            employees
          </div>
        </div>
      </div>
      <ul className="space-y-2 text-[13px]">
        {data.map((d) => (
          <li
            key={d.name}
            className="-mx-1.5 flex cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-0.5 hover:bg-es-blue/5"
            onClick={() => pick(d.name)}
          >
            <span className="inline-flex items-center gap-2">
              <span
                className="size-2.5 rounded-[3px]"
                style={{ background: GROUP_COLOR[d.name] }}
              />
              {GROUP_SHORT[d.name]}
            </span>
            <span className="tabular font-medium">
              {fmtInt(d.value)}{" "}
              <span className="text-secondary-foreground">
                · {((d.value / total) * 100).toFixed(0)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
