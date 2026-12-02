// PDF renderer for the board pack: vector pages drawn with jsPDF from the same
// slide layout as the PowerPoint, so both files match.

import { jsPDF } from "jspdf";

import {
  C,
  H,
  PLOT,
  W,
  chartOverlays,
  insetsOf,
  plotBox,
  type El,
  type Run,
  type SlideSpec,
} from "./layout";

const PT = 1 / 72; // inches per point
const LINE = 1.18; // line height factor

// The built-in PDF fonts only cover Windows-1252; map the few other characters
// the deck or the notes may use, and drop anything else unprintable.
const MAP: Record<string, string> = {
  "→": "->",
  "−": "-",
  "□": "",
  "≥": ">=",
  "≤": "<=",
  " ": " ",
  " ": " ",
  " ": " ",
};
const WIN1252_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function safe(s: string) {
  let out = "";
  for (const ch of s) {
    if (MAP[ch] !== undefined) out += MAP[ch];
    else if (ch.charCodeAt(0) < 256 || WIN1252_EXTRA.includes(ch)) out += ch;
    else out += "?";
  }
  return out;
}

function setFont(doc: jsPDF, r: Pick<Run, "bold" | "italic" | "size">) {
  const style =
    r.bold && r.italic
      ? "bolditalic"
      : r.bold
        ? "bold"
        : r.italic
          ? "italic"
          : "normal";
  doc.setFont("helvetica", style);
  doc.setFontSize(r.size);
}

interface Line {
  text: string;
  run: Run;
  first: boolean;
  dy: number; // gap before this line
}

function layoutRuns(doc: jsPDF, runs: Run[], w: number, scale: number) {
  const lines: Line[] = [];
  let height = 0;
  runs.forEach((r0, idx) => {
    const r = { ...r0, size: r0.size * scale };
    setFont(doc, r);
    const indent = r.indent ?? (r.bullet ? 0.3 : 0);
    const parts = doc.splitTextToSize(
      safe(r.text),
      Math.max(0.2, w - indent),
    ) as string[];
    parts.forEach((t, i) => {
      const dy = i === 0 && idx > 0 ? (r.spaceBefore ?? 0) * PT * scale : 0;
      lines.push({ text: t, run: r, first: i === 0, dy });
      height += dy + r.size * LINE * PT;
    });
  });
  return { lines, height };
}

function drawText(doc: jsPDF, el: Extract<El, { kind: "text" }>) {
  let scale = 1;
  let lay = layoutRuns(doc, el.runs, el.w, scale);
  while (lay.height > el.h + 0.02 && scale > 0.5) {
    scale -= 0.04;
    lay = layoutRuns(doc, el.runs, el.w, scale);
  }
  let y = el.y;
  if (el.valign === "middle") y += (el.h - lay.height) / 2;
  else if (el.valign === "bottom") y += el.h - lay.height;
  for (const ln of lay.lines) {
    const r = ln.run;
    y += ln.dy;
    setFont(doc, r);
    doc.setTextColor(r.color ?? C.ink);
    const indent = r.indent ?? (r.bullet ? 0.3 : 0);
    const lh = r.size * LINE * PT;
    const tw = doc.getTextWidth(ln.text);
    let x = el.x + indent;
    if (el.align === "center") x = el.x + (el.w - tw) / 2;
    else if (el.align === "right") x = el.x + el.w - tw;
    // Baseline sits ~80% down the line box.
    doc.text(ln.text, x, y + lh * 0.78);
    if (r.bullet && ln.first) {
      const s = r.size * 0.42 * PT;
      doc.setDrawColor(r.color ?? C.ink);
      doc.setLineWidth(0.9 * PT);
      doc.rect(el.x + 0.06, y + lh * 0.5 - s / 2, s, s, "S");
    }
    y += lh;
  }
}

function fitLabel(doc: jsPDF, text: string, w: number) {
  let t = safe(text);
  if (doc.getTextWidth(t) <= w) return t;
  while (t.length > 1 && doc.getTextWidth(t + "…") > w) t = t.slice(0, -1);
  return t + "…";
}

function catLabels(
  doc: jsPDF,
  labels: string[],
  pb: { x: number; y: number; w: number; h: number },
) {
  const n = labels.length;
  const slot = pb.w / Math.max(n, 1);
  const size = n > 14 ? 7.5 : 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(size);
  doc.setTextColor(C.muted);
  labels.forEach((l, i) => {
    const parts = (doc.splitTextToSize(safe(l), slot - 0.04) as string[]).slice(
      0,
      2,
    );
    parts.forEach((p, j) => {
      const tw = doc.getTextWidth(p);
      doc.text(
        p,
        pb.x + (i + 0.5) * slot - tw / 2,
        pb.y + pb.h + 0.08 + (j + 0.8) * size * LINE * PT,
      );
    });
  });
  doc.setDrawColor(C.line);
  doc.setLineWidth(0.75 * PT);
  doc.line(pb.x, pb.y + pb.h, pb.x + pb.w, pb.y + pb.h);
}

function drawChart(doc: jsPDF, el: Extract<El, { kind: "chart" }>) {
  const { chart } = el;
  const pb = plotBox(el.x, el.y, el.w, el.h, insetsOf(chart));

  if (chart.type === "stacked") {
    const n = chart.labels.length;
    const slot = pb.w / Math.max(n, 1);
    const bw = slot / (1 + PLOT.gap);
    const k = pb.h / chart.max;
    for (let i = 0; i < n; i++) {
      let acc = chart.base?.[i] ?? 0;
      const x = pb.x + i * slot + (slot - bw) / 2;
      for (const s of chart.series) {
        const v = s.values[i] ?? 0;
        if (v <= 0) continue;
        const y1 = pb.y + pb.h - (acc + v) * k;
        const h = v * k;
        doc.setFillColor(s.color);
        doc.rect(x, y1, bw, h, "F");
        if (chart.showValues && h > 0.17) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9);
          doc.setTextColor(C.white);
          const t = v.toLocaleString("en-US");
          doc.text(
            t,
            x + (bw - doc.getTextWidth(t)) / 2,
            y1 + h / 2 + 9 * 0.35 * PT,
          );
        }
        acc += v;
      }
    }
    catLabels(doc, chart.labels, pb);
  } else if (chart.type === "line") {
    const n = chart.labels.length;
    const slot = pb.w / Math.max(n, 1);
    const yOf = (v: number) =>
      pb.y + pb.h * (1 - (v - chart.min) / (chart.max - chart.min));
    for (const s of chart.series) {
      doc.setDrawColor(s.color);
      doc.setLineWidth(2.5 * PT);
      doc.setLineDashPattern(s.dashed ? [0.09, 0.06] : [], 0);
      for (let i = 1; i < n; i++) {
        const a = s.values[i - 1];
        const b = s.values[i];
        if (a == null || b == null) continue;
        doc.line(
          pb.x + (i - 0.5) * slot,
          yOf(a),
          pb.x + (i + 0.5) * slot,
          yOf(b),
        );
      }
      doc.setLineDashPattern([], 0);
      s.values.forEach((v, i) => {
        if (v == null) return;
        const cx = pb.x + (i + 0.5) * slot;
        doc.setFillColor(s.color);
        doc.circle(cx, yOf(v), 0.05, "F");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.setTextColor(C.ink);
        const t = chart.format(v);
        doc.text(t, cx - doc.getTextWidth(t) / 2, yOf(v) - 0.1);
      });
    }
    catLabels(doc, chart.labels, pb);
  } else if (chart.type === "donut") {
    const total = chart.values.reduce((a, b) => a + b, 0) || 1;
    const ro = Math.min(pb.w, pb.h) / 2;
    const ri = ro * 0.58;
    const cx = pb.x + pb.w / 2;
    const cy = pb.y + pb.h / 2;
    let a0 = -Math.PI / 2;
    chart.values.forEach((v, i) => {
      if (v <= 0) return;
      const a1 = a0 + (v / total) * Math.PI * 2;
      const steps = Math.max(2, Math.ceil((a1 - a0) / 0.04));
      const pts: [number, number][] = [];
      for (let s = 0; s <= steps; s++) {
        const a = a0 + ((a1 - a0) * s) / steps;
        pts.push([cx + ro * Math.cos(a), cy + ro * Math.sin(a)]);
      }
      for (let s = steps; s >= 0; s--) {
        const a = a0 + ((a1 - a0) * s) / steps;
        pts.push([cx + ri * Math.cos(a), cy + ri * Math.sin(a)]);
      }
      const rel = pts
        .slice(1)
        .map((p, j) => [p[0] - pts[j][0], p[1] - pts[j][1]]);
      doc.setFillColor(chart.colors[i]);
      doc.setDrawColor(C.white);
      doc.setLineWidth(1.5 * PT);
      doc.lines(rel, pts[0][0], pts[0][1], [1, 1], "FD", true);
      const share = v / total;
      if (share >= 0.04) {
        const am = (a0 + a1) / 2;
        const rm = (ro + ri) / 2;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(C.white);
        const t = `${Math.round(share * 100)}%`;
        doc.text(
          t,
          cx + rm * Math.cos(am) - doc.getTextWidth(t) / 2,
          cy + rm * Math.sin(am) + 10 * 0.35 * PT,
        );
      }
      a0 = a1;
    });
  } else {
    const n = chart.labels.length;
    const max = Math.max(1, ...chart.values) * 1.12;
    const slot = pb.h / Math.max(n, 1);
    const bh = slot / 1.45;
    chart.labels.forEach((l, i) => {
      const y = pb.y + i * slot + (slot - bh) / 2;
      const w = (chart.values[i] / max) * pb.w;
      doc.setFillColor(chart.colors[i]);
      doc.rect(pb.x, y, w, bh, "F");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(C.ink);
      const lab = fitLabel(doc, l, PLOT.hbar.l - 0.15);
      doc.text(
        lab,
        pb.x - 0.1 - doc.getTextWidth(lab),
        y + bh / 2 + 10 * 0.35 * PT,
      );
      doc.setFont("helvetica", "bold");
      doc.text(
        chart.values[i].toLocaleString("en-US"),
        pb.x + w + 0.07,
        y + bh / 2 + 10 * 0.35 * PT,
      );
    });
    doc.setDrawColor(C.line);
    doc.setLineWidth(0.75 * PT);
    doc.line(pb.x, pb.y, pb.x, pb.y + pb.h);
  }
}

function drawTable(doc: jsPDF, el: Extract<El, { kind: "table" }>) {
  const cols = el.colW.map((f) => f * el.w);
  const rows = [
    {
      cells: el.header,
      header: true,
      bold: true,
      color: undefined as string | undefined,
    },
    ...el.rows.map((r) => ({ ...r, header: false })),
  ];
  let y = el.y;
  rows.forEach((r, ri) => {
    const fill = r.header
      ? C.navy
      : r.bold
        ? "#E6EEF3"
        : ri % 2 === 0
          ? C.panel
          : C.white;
    doc.setFillColor(fill);
    doc.setDrawColor(C.line);
    doc.setLineWidth(0.5 * PT);
    doc.rect(el.x, y, el.w, el.rowH, "FD");
    let x = el.x;
    r.cells.forEach((t, i) => {
      doc.setFont("helvetica", r.bold || i === 0 ? "bold" : "normal");
      doc.setFontSize(r.header ? 11 : 12);
      doc.setTextColor(
        r.header ? C.white : i === 0 && r.color ? r.color : C.ink,
      );
      const pad = 0.11;
      const lines = (
        doc.splitTextToSize(safe(t), cols[i] - 2 * pad) as string[]
      ).slice(0, 2);
      const lh = (r.header ? 11 : 12) * LINE * PT;
      const top = y + (el.rowH - lines.length * lh) / 2;
      lines.forEach((ln, j) => {
        const tw = doc.getTextWidth(ln);
        const tx =
          el.align[i] === "right"
            ? x + cols[i] - pad - tw
            : el.align[i] === "center"
              ? x + (cols[i] - tw) / 2
              : x + pad;
        doc.text(ln, tx, top + (j + 0.78) * lh);
      });
      x += cols[i];
    });
    y += el.rowH;
  });
}

function drawEl(doc: jsPDF, el: El) {
  switch (el.kind) {
    case "rect": {
      const style = el.fill && el.line ? "FD" : el.fill ? "F" : "S";
      if (el.fill) doc.setFillColor(el.fill);
      if (el.line) {
        doc.setDrawColor(el.line);
        doc.setLineWidth((el.lineW ?? 0.75) * PT);
      }
      doc.rect(el.x, el.y, el.w, el.h, style);
      return;
    }
    case "line":
      doc.setDrawColor(el.color);
      doc.setLineWidth(el.width * PT);
      doc.setLineDashPattern(el.dash ? [0.08, 0.05] : [], 0);
      doc.line(el.x1, el.y1, el.x2, el.y2);
      doc.setLineDashPattern([], 0);
      return;
    case "image":
      doc.addImage(el.data, "PNG", el.x, el.y, el.w, el.h, undefined, "FAST");
      return;
    case "text":
      drawText(doc, el);
      return;
    case "table":
      drawTable(doc, el);
      return;
    case "chart":
      drawChart(doc, el);
      for (const o of chartOverlays(el)) drawEl(doc, o);
  }
}

export function renderPdf(
  slides: SlideSpec[],
  meta: { title: string; subject: string },
): Blob {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "in",
    format: [W, H],
    compress: true,
  });
  doc.setProperties({
    title: meta.title,
    subject: meta.subject,
    author: "EnergySolutions HR",
    creator: "HR Command Center",
  });
  slides.forEach((s, i) => {
    if (i > 0) doc.addPage([W, H], "landscape");
    for (const el of s.els) drawEl(doc, el);
  });
  return doc.output("blob");
}
