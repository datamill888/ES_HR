const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const fmtInt = (n: number | null | undefined) =>
  n == null ? "—" : int.format(Math.round(n));
export const fmt1 = (n: number | null | undefined) =>
  n == null ? "—" : one.format(n);
export const fmtPct = (n: number | null | undefined, digits = 1) =>
  n == null || !Number.isFinite(n) ? "—" : `${n.toFixed(digits)}%`;
export const fmtShare = (n: number | null | undefined, digits = 0) =>
  n == null || !Number.isFinite(n) ? "—" : `${(n * 100).toFixed(digits)}%`;
export const fmtSigned = (n: number) =>
  n > 0 ? `+${fmtInt(n)}` : n < 0 ? `(${fmtInt(-n)})` : "0";
export const fmtDelta = (n: number) =>
  n > 0 ? `+${fmtInt(n)}` : n < 0 ? `−${fmtInt(-n)}` : "±0";

export function toCsv(
  rows: Record<string, unknown>[],
  columns: { key: string; label: string }[],
): string {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    columns.map((c) => esc(c.label)).join(","),
    ...rows.map((r) => columns.map((c) => esc(r[c.key])).join(",")),
  ].join("\n");
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
