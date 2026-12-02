// PowerPoint renderer for the board pack: native, editable charts and text.

import PptxGenJS from "pptxgenjs";

import {
  C,
  chartOverlays,
  insetsOf,
  type El,
  type Run,
  type SlideSpec,
} from "./layout";

const hex = (c: string) => c.replace("#", "").toUpperCase();
const FONT = "Calibri";
const FONT_LIGHT = "Calibri Light";

type Slide = ReturnType<PptxGenJS["addSlide"]>;

function textRuns(runs: Run[]): PptxGenJS.TextProps[] {
  return runs.map((r, i) => ({
    text: r.text,
    options: {
      fontSize: r.size,
      color: hex(r.color ?? C.ink),
      bold: r.bold,
      italic: r.italic,
      breakLine: i < runs.length - 1,
      paraSpaceBefore: r.spaceBefore ?? 0,
      // Notes under a bullet use an invisible bullet so they align with its text.
      bullet: r.bullet
        ? { code: "25A1", indent: Math.round((r.indent ?? 0.3) * 72) }
        : r.indent
          ? { code: "00A0", indent: Math.round(r.indent * 72) }
          : false,
    },
  }));
}

function drawEl(pptx: PptxGenJS, slide: Slide, el: El) {
  switch (el.kind) {
    case "rect":
      slide.addShape(pptx.ShapeType.rect, {
        x: el.x,
        y: el.y,
        w: el.w,
        h: el.h,
        fill: el.fill ? { color: hex(el.fill) } : { type: "none" },
        line: el.line
          ? { color: hex(el.line), width: el.lineW ?? 0.75 }
          : { type: "none" },
      });
      return;
    case "line":
      slide.addShape(pptx.ShapeType.line, {
        x: Math.min(el.x1, el.x2),
        y: Math.min(el.y1, el.y2),
        w: Math.abs(el.x2 - el.x1),
        h: Math.abs(el.y2 - el.y1),
        line: {
          color: hex(el.color),
          width: el.width,
          dashType: el.dash ? "dash" : "solid",
        },
      });
      return;
    case "image":
      slide.addImage({ data: el.data, x: el.x, y: el.y, w: el.w, h: el.h });
      return;
    case "text":
      slide.addText(textRuns(el.runs), {
        x: el.x,
        y: el.y,
        w: el.w,
        h: el.h,
        margin: 0,
        fontFace: el.font === "light" ? FONT_LIGHT : FONT,
        align: el.align ?? "left",
        valign: el.valign ?? "top",
        fit: "shrink",
      });
      return;
    case "table": {
      const head = el.header.map((t, i) => ({
        text: t,
        options: {
          bold: true,
          color: "FFFFFF",
          fill: { color: hex(C.navy) },
          align: el.align[i],
        },
      }));
      const body = el.rows.map((r, ri) =>
        r.cells.map((t, i) => ({
          text: t,
          options: {
            bold: r.bold || i === 0,
            color: hex(i === 0 && r.color ? r.color : C.ink),
            fill: { color: r.bold ? "E6EEF3" : ri % 2 ? "F4F7F9" : "FFFFFF" },
            align: el.align[i],
          },
        })),
      );
      slide.addTable([head, ...body] as PptxGenJS.TableRow[], {
        x: el.x,
        y: el.y,
        w: el.w,
        colW: el.colW.map((f) => f * el.w),
        rowH: el.rowH,
        fontFace: FONT,
        fontSize: 12,
        valign: "middle",
        border: { type: "solid", pt: 0.5, color: hex(C.line) },
        margin: [0.03, 0.12, 0.03, 0.12], // inches
      });
      return;
    }
    case "chart":
      drawChart(pptx, slide, el);
      for (const o of chartOverlays(el)) drawEl(pptx, slide, o);
  }
}

function drawChart(
  pptx: PptxGenJS,
  slide: Slide,
  el: Extract<El, { kind: "chart" }>,
) {
  const { chart } = el;
  const ins = insetsOf(chart);
  const layout = {
    x: ins.l / el.w,
    y: ins.t / el.h,
    w: (el.w - ins.l - ins.r) / el.w,
    h: (el.h - ins.t - ins.b) / el.h,
  };
  const common = {
    x: el.x,
    y: el.y,
    w: el.w,
    h: el.h,
    layout,
    showLegend: false,
    showTitle: false,
    valAxisHidden: true,
    valGridLine: { style: "none" as const },
    catGridLine: { style: "none" as const },
    catAxisLabelFontFace: FONT,
    catAxisLabelFontSize: 10,
    catAxisLabelColor: hex(C.muted),
    catAxisLineShow: true,
    catAxisLineColor: hex(C.line),
    dataLabelFontFace: FONT,
  };

  if (chart.type === "stacked") {
    const series = [
      ...(chart.base
        ? [{ name: "Base", color: "#FFFFFF", values: chart.base }]
        : []),
      ...chart.series,
    ];
    slide.addChart(
      pptx.ChartType.bar,
      series.map((s) => ({
        name: s.name,
        labels: chart.labels,
        values: s.values,
      })),
      {
        ...common,
        barDir: "col",
        barGrouping: "stacked",
        barGapWidthPct: 60,
        chartColors: series.map((s) => hex(s.color)),
        valAxisMinVal: 0,
        valAxisMaxVal: chart.max,
        catAxisLabelFontSize: chart.labels.length > 14 ? 8 : 10,
        showValue: chart.showValues,
        // White labels: readable on the coloured segments, invisible on the white base.
        dataLabelColor: "FFFFFF",
        dataLabelFontSize: 9,
        dataLabelFontBold: true,
        // Labels below ~3% of the axis would overlap on thin slivers: hide them.
        dataLabelFormatCode: `[<${Math.max(1, Math.ceil(chart.max * 0.03))}]"";#,##0`,
        dataLabelPosition: "ctr",
      },
    );
  } else if (chart.type === "line") {
    slide.addChart(
      pptx.ChartType.line,
      chart.series.map((s) => ({
        name: s.name,
        labels: chart.labels,
        values: s.values as number[],
      })),
      {
        ...common,
        chartColors: chart.series.map((s) => hex(s.color)),
        lineSize: 2.5,
        lineDataSymbol: "circle",
        lineDataSymbolSize: 7,
        valAxisMinVal: chart.min,
        valAxisMaxVal: chart.max,
        showValue: true,
        dataLabelPosition: "t",
        dataLabelFontSize: 10,
        dataLabelColor: hex(C.ink),
        dataLabelFormatCode: "0.00",
        displayBlanksAs: "gap",
      },
    );
  } else if (chart.type === "donut") {
    slide.addChart(
      pptx.ChartType.doughnut,
      [{ name: "Headcount", labels: chart.labels, values: chart.values }],
      {
        ...common,
        holeSize: 58,
        chartColors: chart.colors.map(hex),
        showPercent: true,
        showValue: false,
        dataLabelColor: "FFFFFF",
        dataLabelFontSize: 10,
        dataLabelFontBold: true,
        dataLabelFormatCode: "0%",
      },
    );
  } else {
    slide.addChart(
      pptx.ChartType.bar,
      [{ name: "Count", labels: chart.labels, values: chart.values }],
      {
        ...common,
        barDir: "bar",
        barGapWidthPct: 45,
        catAxisOrientation: "maxMin" as "minMax",
        catAxisLabelFontSize: 10,
        catAxisLabelColor: hex(C.ink),
        chartColors: chart.colors.map(hex),
        valAxisMinVal: 0,
        showValue: true,
        dataLabelPosition: "outEnd",
        dataLabelFontSize: 10,
        dataLabelFontBold: true,
        dataLabelColor: hex(C.ink),
        dataLabelFormatCode: "#,##0",
      },
    );
  }
}

/** Builds the deck and returns it as a Blob. */
export async function renderPptx(
  slides: SlideSpec[],
  meta: { title: string; subject: string },
): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "EnergySolutions HR";
  pptx.company = "EnergySolutions";
  pptx.title = meta.title;
  pptx.subject = meta.subject;
  pptx.theme = { headFontFace: FONT_LIGHT, bodyFontFace: FONT };
  for (const spec of slides) {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };
    for (const el of spec.els) drawEl(pptx, slide, el);
  }
  return (await pptx.write({ outputType: "blob" })) as Blob;
}
