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
  /** Category, e.g. "Workforce". */
  title: z.string().max(200),
  /** Optional one-line headline shown under the category. */
  headline: z.string().max(300).default(""),
  /** Open text. Lines starting with "-", "*" or "•" are bullets. */
  body: z.string().max(8000).default(""),
  /** Legacy structured items (versions saved before open text); read-only. */
  items: z.array(boardItemSchema).max(100).default([]),
});

export const boardContentSchema = z.object({
  /** Optional key message for the whole update. */
  headline: z.string().max(300).default(""),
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
  headline: "",
  sections: [
    {
      id: "workforce",
      title: "Workforce",
      headline: "",
      body: "- Voluntary turnover trending under 10%\n- Craft recruiting continued success",
      items: [],
    },
    {
      id: "filled",
      title: "Staffing — Key Positions Filled",
      headline: "",
      body: "- Mariella Zhivkova – Controller\n- Tracy Honeycutt – VP, QA",
      items: [],
    },
    {
      id: "open",
      title: "Staffing — Key Open Positions",
      headline: "",
      body: "- VP, Nuclear Projects – ESNS\n- Labor Relations Manager",
      items: [],
    },
    {
      id: "hires",
      title: "New Hires (including ESNS)",
      headline: "",
      body: "- YTD 2026: 295\n- Not including union hires",
      items: [],
    },
  ],
};

const legacyLine = (i: BoardItem) =>
  `- ${i.text}${i.date ? ` (${i.date})` : ""}${i.note ? ` — ${i.note}` : ""}`;

/** Upgrades versions saved with structured items to open text. */
export function normalizeContent(
  c: BoardContent | null | undefined,
): BoardContent {
  if (!c) return DEFAULT_BOARD_CONTENT;
  return {
    headline: c.headline ?? "",
    sections: (c.sections ?? []).map((s) => {
      const legacy = (s.items ?? []).filter((i) => i.text.trim());
      const body =
        (s.body ?? "").trim() || !legacy.length
          ? (s.body ?? "")
          : legacy.map(legacyLine).join("\n");
      return {
        id: s.id,
        title: s.title,
        headline: s.headline ?? "",
        body,
        items: [],
      };
    }),
  };
}

export type BodyLine = { kind: "bullet" | "text" | "gap"; text: string };

/** Splits open text into bullets, paragraphs and blank-line gaps. */
export function parseBody(body: string): BodyLine[] {
  const out: BodyLine[] = [];
  for (const raw of body.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) {
      if (out.length && out[out.length - 1].kind !== "gap")
        out.push({ kind: "gap", text: "" });
      continue;
    }
    const m = /^[-*•▪□]\s*(.*)$/.exec(line);
    out.push(m ? { kind: "bullet", text: m[1] } : { kind: "text", text: line });
  }
  while (out.length && out[out.length - 1].kind === "gap") out.pop();
  return out;
}

// ---------------------------------------------------------------- diffing

export type LineChange = { kind: "same" | "added" | "removed"; text: string };

/** Line-level diff (longest common subsequence). */
export function diffLines(before: string, after: string): LineChange[] {
  const a = before
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim());
  const b = after
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim());
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] =
        a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: LineChange[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: b[j] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1])
      out.push({ kind: "removed", text: a[i++] });
    else out.push({ kind: "added", text: b[j++] });
  }
  while (i < n) out.push({ kind: "removed", text: a[i++] });
  while (j < m) out.push({ kind: "added", text: b[j++] });
  return out;
}

export interface SectionDiff {
  id: string;
  title: string;
  status: "added" | "removed" | "changed" | "same";
  titleBefore?: string;
  headlineBefore?: string;
  headline: string;
  lines: LineChange[];
}

export interface ContentDiff {
  headlineBefore: string | null; // null = unchanged
  sections: SectionDiff[];
}

/** What changed from `before` to `after`, matched by section id. */
export function diffContent(
  before: BoardContent | null,
  after: BoardContent,
): ContentDiff {
  const b = before ? normalizeContent(before) : null;
  const a = normalizeContent(after);
  const prev = new Map((b?.sections ?? []).map((s) => [s.id, s]));
  const sections: SectionDiff[] = a.sections.map((s) => {
    const o = prev.get(s.id);
    if (!o)
      return {
        id: s.id,
        title: s.title,
        status: b ? "added" : "same",
        headline: s.headline,
        lines: diffLines(b ? "" : s.body, s.body),
      };
    const lines = diffLines(o.body, s.body);
    const changed =
      o.title !== s.title ||
      o.headline !== s.headline ||
      lines.some((l) => l.kind !== "same");
    return {
      id: s.id,
      title: s.title,
      status: changed ? "changed" : "same",
      titleBefore: o.title !== s.title ? o.title : undefined,
      headlineBefore: o.headline !== s.headline ? o.headline : undefined,
      headline: s.headline,
      lines,
    };
  });
  const ids = new Set(a.sections.map((s) => s.id));
  for (const o of b?.sections ?? [])
    if (!ids.has(o.id))
      sections.push({
        id: o.id,
        title: o.title,
        status: "removed",
        headline: o.headline,
        lines: diffLines(o.body, ""),
      });
  return {
    headlineBefore: b && b.headline !== a.headline ? b.headline : null,
    sections,
  };
}

export function diffCount(d: ContentDiff) {
  let added = 0;
  let removed = 0;
  let changed = d.headlineBefore != null ? 1 : 0;
  for (const s of d.sections) {
    for (const l of s.lines) {
      if (l.kind === "added") added++;
      else if (l.kind === "removed") removed++;
    }
    if (s.titleBefore !== undefined) changed++;
    if (s.headlineBefore !== undefined) changed++;
    if (s.status === "added" && !s.lines.length) added++;
    if (s.status === "removed" && !s.lines.length) removed++;
  }
  return { added, removed, changed };
}
