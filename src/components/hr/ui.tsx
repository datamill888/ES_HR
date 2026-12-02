import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Info, Minus } from "lucide-react";

import { GROUP_COLOR, GROUP_SHORT, type GroupKey } from "@/lib/hr/shared";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cx(
        "es-card flex min-w-0 flex-col rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(16,40,64,0.04),0_4px_16px_-8px_rgba(16,40,64,0.10)]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {title && (
              <h3 className="text-[15px] font-semibold tracking-tight text-es-ink">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-secondary-foreground">
                {subtitle}
              </p>
            )}
          </div>
          {actions && (
            <div className="no-print flex shrink-0 items-center gap-2">
              {actions}
            </div>
          )}
        </header>
      )}
      <div className={cx("min-w-0 flex-1 px-5 pb-5 pt-3", bodyClassName)}>
        {children}
      </div>
    </section>
  );
}

export type Tone = "good" | "bad" | "neutral";

export function Kpi({
  label,
  value,
  sub,
  delta,
  tone = "neutral",
  accent = "var(--es-blue)",
  hint,
  children,
  onClick,
}: {
  onClick?: () => void;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  delta?: ReactNode;
  tone?: Tone;
  accent?: string;
  hint?: string;
  children?: ReactNode;
}) {
  const toneClass =
    tone === "good"
      ? "bg-[#e9f7ec] text-[#237a35]"
      : tone === "bad"
        ? "bg-[#fdecec] text-[#b4232c]"
        : "bg-secondary text-secondary-foreground";
  return (
    <div
      className={cx(
        "es-card relative overflow-hidden rounded-xl border border-border bg-card px-5 py-4 shadow-[0_1px_2px_rgba(16,40,64,0.04)]",
        onClick &&
          "cursor-pointer transition-shadow hover:border-es-blue/40 hover:shadow-md",
      )}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      title={onClick ? "Click for the detail" : undefined}
    >
      <span
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: accent }}
      />
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-secondary-foreground">
        {label}
        {hint && (
          <span
            title={hint}
            className="no-print cursor-help text-secondary-foreground/70"
          >
            <Info className="size-3.5" />
          </span>
        )}
      </div>
      <div className="tabular mt-1.5 text-[30px] font-semibold leading-none tracking-tight text-es-ink">
        {value}
      </div>
      <div className="mt-2 flex min-h-5 flex-wrap items-center gap-2 text-xs text-secondary-foreground">
        {delta != null && (
          <span
            className={cx(
              "tabular inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium",
              toneClass,
            )}
          >
            {tone === "good" ? (
              <ArrowUpRight className="size-3" />
            ) : tone === "bad" ? (
              <ArrowDownRight className="size-3" />
            ) : (
              <Minus className="size-3" />
            )}
            {delta}
          </span>
        )}
        {sub && <span>{sub}</span>}
      </div>
      {children}
    </div>
  );
}

export function SegmentDot({
  segment,
  label,
}: {
  segment: GroupKey;
  label?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        className="size-2.5 shrink-0 rounded-[3px]"
        style={{ background: GROUP_COLOR[segment] }}
      />
      {label ?? GROUP_SHORT[segment]}
    </span>
  );
}

export function Legend({
  items,
}: {
  items: { label: string; color: string; dashed?: boolean }[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          {i.dashed ? (
            <span
              className="w-4 border-t-2 border-dashed"
              style={{ borderColor: i.color }}
            />
          ) : (
            <span
              className="size-2.5 rounded-[3px]"
              style={{ background: i.color }}
            />
          )}
          {i.label}
        </span>
      ))}
    </div>
  );
}

export function Empty({
  children = "No records for the current filters.",
}: {
  children?: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-32 items-center justify-center rounded-lg border border-dashed border-border text-sm text-secondary-foreground">
      {children}
    </div>
  );
}

/** Horizontal bar list — the most legible way to rank categories with long names. */
export function BarList({
  items,
  color = "var(--es-blue)",
  colorOf,
  max,
  format = (n: number) => n.toLocaleString("en-US"),
  total,
  onPick,
}: {
  /** Makes each row clickable (opens its detail). */
  onPick?: (name: string) => void;
  items: { name: string; value: number }[];
  color?: string;
  colorOf?: (name: string) => string;
  max?: number;
  format?: (n: number) => string;
  total?: number;
}) {
  if (!items.length) return <Empty />;
  const top = max ?? Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li
          key={i.name}
          className={cx(
            "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-[13px]",
            onPick &&
              "-mx-1.5 cursor-pointer rounded-md px-1.5 py-0.5 hover:bg-es-blue/5",
          )}
          onClick={onPick ? () => onPick(i.name) : undefined}
          title={onPick ? `${i.name} — click for the detail` : undefined}
        >
          <div className="min-w-0">
            <div className="truncate text-es-ink" title={i.name}>
              {i.name}
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${(i.value / top) * 100}%`,
                  background: colorOf?.(i.name) ?? color,
                }}
              />
            </div>
          </div>
          <div className="tabular w-16 text-right font-medium text-es-ink">
            {format(i.value)}
            {total ? (
              <div className="text-[11px] font-normal text-secondary-foreground">
                {((i.value / total) * 100).toFixed(0)}%
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
