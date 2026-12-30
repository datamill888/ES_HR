import { createContext, useContext } from "react";

/** Board pack or PTO deck, as PowerPoint or PDF. */
export type PackKind = "pptx" | "pdf" | "pto-pptx" | "pto-pdf";

export interface BoardPackApi {
  run: (kind: PackKind) => void;
  busy: PackKind | null;
  error: string | null;
}

/** Lets any panel trigger the board pack download built in the page. */
export const BoardPackContext = createContext<BoardPackApi | null>(null);
export const useBoardPack = () => useContext(BoardPackContext);
