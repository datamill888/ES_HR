// Builds and downloads the board pack. Heavy libraries load only on demand.

import type { BoardContent } from "@/lib/hr/board-update";
import type { Model, Scope } from "@/lib/hr/model";
import type { PtoPayload } from "@/lib/hr/pto";
import type { HireHistoryRow } from "@/lib/hr/shared";

import type { PackKind } from "./context";

export interface PackInput {
  model: Model;
  scope: Scope;
  segmentsFiltered: boolean;
  viewLabel: string;
  history: HireHistoryRow[];
  notes: BoardContent | null;
  notesPeriod: string;
  notesUpdated: string | null;
}

async function logoDataUrl(): Promise<string> {
  const res = await fetch("/energysolutions-logo.png");
  const blob = await res.blob();
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function buildBoardPack(
  kind: Extract<PackKind, "pptx" | "pdf">,
  input: PackInput,
) {
  const [{ buildDeck }, { buildSlides }, logo] = await Promise.all([
    import("@/lib/hr/deck"),
    import("./layout"),
    logoDataUrl(),
  ]);
  const deck = buildDeck(input.model, {
    scope: input.scope,
    segmentsFiltered: input.segmentsFiltered,
    history: input.history,
    notes: input.notes,
    notesPeriod: input.notesPeriod,
    notesUpdated: input.notesUpdated,
    viewLabel: input.viewLabel,
  });
  const slides = buildSlides(deck, logo);
  const meta = {
    title: `HR Board Update · ${deck.meetingLabel}`,
    subject: `EnergySolutions HR update, data as of ${deck.asOf}`,
  };
  const stamp = (
    input.model.asOf ?? new Date().toISOString().slice(0, 10)
  ).replace(/-/g, "");
  const base = `EnergySolutions_HR_Board_Update_${stamp}`;
  if (kind === "pptx") {
    const { renderPptx } = await import("./pptx");
    download(await renderPptx(slides, meta), `${base}.pptx`);
  } else {
    const { renderPdf } = await import("./pdf");
    download(renderPdf(slides, meta), `${base}.pdf`);
  }
}

/** The PTO deck: same page design as the board pack, PowerPoint or PDF. */
export async function buildPtoPack(
  kind: "pptx" | "pdf",
  input: { model: Model; pto: PtoPayload; filterLine: string },
) {
  const [{ buildPtoDeck }, { buildPtoSlides }, logo] = await Promise.all([
    import("@/lib/hr/pto-deck"),
    import("./pto-layout"),
    logoDataUrl(),
  ]);
  const deck = buildPtoDeck(input.model, input.pto, {
    filterLine: input.filterLine,
  });
  const slides = buildPtoSlides(deck, logo);
  const meta = {
    title: `PTO Update · ${deck.year}`,
    subject: `EnergySolutions PTO, ADP balances as of ${deck.asOf}`,
  };
  const stamp = (input.pto.asOf ?? new Date().toISOString().slice(0, 10)).replace(
    /-/g,
    "",
  );
  const base = `EnergySolutions_PTO_Update_${stamp}`;
  if (kind === "pptx") {
    const { renderPptx } = await import("./pptx");
    download(await renderPptx(slides, meta), `${base}.pptx`);
  } else {
    const { renderPdf } = await import("./pdf");
    download(renderPdf(slides, meta), `${base}.pdf`);
  }
}
