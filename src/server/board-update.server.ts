import { desc, eq } from "drizzle-orm";

import { boardUpdateRevisions as rev } from "../../db/schema";
import { getServerSession } from "./auth";
import { db, hasDatabase } from "./db";

import {
  boardContentSchema,
  type BoardUpdateState,
  type Revision,
  type RevisionMeta,
  type SaveBoardUpdateInput,
} from "@/lib/hr/board-update";

const HISTORY_LIMIT = 200;

const meta = {
  id: rev.id,
  createdAt: rev.createdAt,
  authorName: rev.authorName,
  period: rev.period,
  summary: rev.summary,
};

function toMeta(r: {
  id: number;
  createdAt: Date;
  authorName: string;
  period: string;
  summary: string;
}): RevisionMeta {
  return { ...r, createdAt: r.createdAt.toISOString() };
}

function parseContent(value: unknown) {
  const parsed = boardContentSchema.safeParse(value);
  return parsed.success ? parsed.data : { sections: [] };
}

export class StaleEditError extends Error {}

export async function loadBoardUpdate(): Promise<BoardUpdateState> {
  if (!hasDatabase()) {
    return {
      available: false,
      error: "This deployment has no app database configured.",
      latest: null,
      history: [],
    };
  }
  try {
    const history = await db
      .select(meta)
      .from(rev)
      .orderBy(desc(rev.id))
      .limit(HISTORY_LIMIT);
    let latest: Revision | null = null;
    if (history.length) {
      const [row] = await db
        .select()
        .from(rev)
        .where(eq(rev.id, history[0].id));
      latest = { ...toMeta(row), content: parseContent(row.content) };
    }
    return {
      available: true,
      error: null,
      latest,
      history: history.map(toMeta),
    };
  } catch (error) {
    console.error("board update load failed", error);
    return {
      available: false,
      error:
        "Board notes storage isn't reachable right now (its table may not be created yet in this environment).",
      latest: null,
      history: [],
    };
  }
}

export async function loadRevision(id: number): Promise<Revision | null> {
  const [row] = await db.select().from(rev).where(eq(rev.id, id));
  return row ? { ...toMeta(row), content: parseContent(row.content) } : null;
}

export async function saveBoardUpdate(
  request: Request,
  input: SaveBoardUpdateInput,
): Promise<Revision> {
  const session = await getServerSession(request);
  const user = session?.user;
  const authorSub = user?.sub ?? "unknown";
  const authorName = user?.name?.trim() || user?.email || authorSub;

  return db.transaction(async (tx) => {
    // Refuse to silently overwrite someone else's newer save.
    const [current] = await tx
      .select({ id: rev.id })
      .from(rev)
      .orderBy(desc(rev.id))
      .limit(1);
    if ((current?.id ?? null) !== input.baseId) {
      throw new StaleEditError(
        "Someone saved a newer version while you were editing. Reload to see it, then reapply your changes.",
      );
    }
    const content = {
      sections: input.content.sections
        .map((s) => ({
          ...s,
          title: s.title.trim(),
          items: s.items
            .map((i) => ({ ...i, text: i.text.trim(), note: i.note.trim() }))
            .filter((i) => i.text || i.note),
        }))
        .filter((s) => s.title || s.items.length),
    };
    const [row] = await tx
      .insert(rev)
      .values({
        authorSub,
        authorName,
        period: input.period.trim(),
        summary: input.summary.trim(),
        content,
      })
      .returning();
    return { ...toMeta(row), content };
  });
}
