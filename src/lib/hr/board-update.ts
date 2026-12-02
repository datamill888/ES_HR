import { z } from "zod";

// Client-safe model for the editable Board Update notes.

export const boardItemSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(500),
  /** Optional date for the item (e.g. date a position was filled), YYYY-MM-DD. */
  date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .default(""),
  /** Optional supporting note shown under the item. */
  note: z.string().max(1000).default(""),
});

export const boardSectionSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().max(200),
  items: z.array(boardItemSchema).max(100),
});

export const boardContentSchema = z.object({
  sections: z.array(boardSectionSchema).max(30),
});

export type BoardItem = z.infer<typeof boardItemSchema>;
export type BoardSection = z.infer<typeof boardSectionSchema>;
export type BoardContent = z.infer<typeof boardContentSchema>;

export const saveBoardUpdateSchema = z.object({
  /** The revision the editor started from; null when there was none. */
  baseId: z.number().int().nullable(),
  period: z.string().max(100),
  summary: z.string().max(500),
  content: boardContentSchema,
});
export type SaveBoardUpdateInput = z.infer<typeof saveBoardUpdateSchema>;

export interface RevisionMeta {
  id: number;
  createdAt: string; // ISO timestamp
  authorName: string;
  period: string;
  summary: string;
}

export interface Revision extends RevisionMeta {
  content: BoardContent;
}

export interface BoardUpdateState {
  /** False when the deployment has no app database (notes can't be saved). */
  available: boolean;
  error: string | null;
  latest: Revision | null;
  history: RevisionMeta[];
}

/** Starting content, taken from the current HR board slide. */
export const DEFAULT_BOARD_CONTENT: BoardContent = {
  sections: [
    {
      id: "workforce",
      title: "Workforce",
      items: [
        {
          id: "w1",
          text: "Voluntary turnover trending under 10%",
          date: "",
          note: "",
        },
        {
          id: "w2",
          text: "Craft recruiting continued success",
          date: "",
          note: "",
        },
      ],
    },
    {
      id: "filled",
      title: "Staffing — Key Positions Filled",
      items: [
        {
          id: "f1",
          text: "Mariella Zhivkova – Controller",
          date: "",
          note: "",
        },
        { id: "f2", text: "Tracy Honeycutt – VP, QA", date: "", note: "" },
      ],
    },
    {
      id: "open",
      title: "Staffing — Key Open Positions",
      items: [
        { id: "o1", text: "VP, Nuclear Projects – ESNS", date: "", note: "" },
        { id: "o2", text: "Labor Relations Manager", date: "", note: "" },
      ],
    },
    {
      id: "hires",
      title: "New Hires (including ESNS)",
      items: [
        { id: "h1", text: "YTD 2026: 295", date: "", note: "" },
        { id: "h2", text: "Not including union hires", date: "", note: "" },
      ],
    },
  ],
};

// ---------------------------------------------------------------- diffing

export type ItemChange =
  | { kind: "added"; section: string; item: BoardItem }
  | { kind: "removed"; section: string; item: BoardItem }
  | { kind: "changed"; section: string; item: BoardItem; before: BoardItem };

export interface ContentDiff {
  items: ItemChange[];
  sectionsAdded: string[];
  sectionsRemoved: string[];
  sectionsRenamed: { from: string; to: string }[];
}

/** What changed from `before` to `after`, matched by section and item id. */
export function diffContent(
  before: BoardContent | null,
  after: BoardContent,
): ContentDiff {
  const diff: ContentDiff = {
    items: [],
    sectionsAdded: [],
    sectionsRemoved: [],
    sectionsRenamed: [],
  };
  const prev = new Map((before?.sections ?? []).map((s) => [s.id, s]));
  const next = new Map(after.sections.map((s) => [s.id, s]));
  for (const s of after.sections) {
    const old = prev.get(s.id);
    if (!old) {
      diff.sectionsAdded.push(s.title);
      for (const item of s.items)
        diff.items.push({ kind: "added", section: s.title, item });
      continue;
    }
    if (old.title !== s.title)
      diff.sectionsRenamed.push({ from: old.title, to: s.title });
    const oldItems = new Map(old.items.map((i) => [i.id, i]));
    const newIds = new Set(s.items.map((i) => i.id));
    for (const item of s.items) {
      const o = oldItems.get(item.id);
      if (!o) diff.items.push({ kind: "added", section: s.title, item });
      else if (
        o.text !== item.text ||
        o.date !== item.date ||
        o.note !== item.note
      )
        diff.items.push({ kind: "changed", section: s.title, item, before: o });
    }
    for (const o of old.items)
      if (!newIds.has(o.id))
        diff.items.push({ kind: "removed", section: s.title, item: o });
  }
  for (const s of before?.sections ?? []) {
    if (next.has(s.id)) continue;
    diff.sectionsRemoved.push(s.title);
    for (const item of s.items)
      diff.items.push({ kind: "removed", section: s.title, item });
  }
  return diff;
}

export function diffCount(d: ContentDiff) {
  return {
    added: d.items.filter((c) => c.kind === "added").length,
    removed: d.items.filter((c) => c.kind === "removed").length,
    changed:
      d.items.filter((c) => c.kind === "changed").length +
      d.sectionsRenamed.length,
  };
}
