import { eq, inArray } from "drizzle-orm";

import { termReasonCategories as rc } from "../../db/schema";
import { getServerSession } from "./auth";
import { db, hasDatabase } from "./db";

import {
  REASON_CATEGORIES,
  type ReasonCategory,
  type ReasonMap,
} from "@/lib/hr/shared";
import type { ReasonMapState, SaveReasonMapInput } from "@/lib/hr/reason-map";

const isCategory = (v: string): v is ReasonCategory =>
  (REASON_CATEGORIES as readonly string[]).includes(v);

export async function loadReasonMap(): Promise<ReasonMapState> {
  if (!hasDatabase())
    return {
      available: false,
      error: "This deployment has no app database configured.",
      map: {},
      changes: [],
    };
  try {
    const rows = await db.select().from(rc);
    const map: ReasonMap = {};
    for (const r of rows)
      if (isCategory(r.category)) map[r.reasonCode] = r.category;
    return {
      available: true,
      error: null,
      map,
      changes: rows
        .map((r) => ({
          code: r.reasonCode,
          category: r.category,
          updatedAt: r.updatedAt.toISOString(),
          updatedBy: r.updatedBy,
        }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    };
  } catch (error) {
    console.error("reason map load failed", error);
    return {
      available: false,
      error:
        "Reason-category storage isn't reachable right now (its table may not be created yet in this environment).",
      map: {},
      changes: [],
    };
  }
}

/** Sets (or, with category null, resets to the built-in rule) reason codes. */
export async function saveReasonMap(
  request: Request,
  input: SaveReasonMapInput,
): Promise<ReasonMapState> {
  const session = await getServerSession(request);
  const user = session?.user;
  const who = user?.name?.trim() || user?.email || user?.sub || "unknown";
  await db.transaction(async (tx) => {
    const reset = input.changes
      .filter((c) => c.category == null)
      .map((c) => c.code);
    if (reset.length) await tx.delete(rc).where(inArray(rc.reasonCode, reset));
    for (const c of input.changes) {
      if (c.category == null) continue;
      const [existing] = await tx
        .select({ code: rc.reasonCode })
        .from(rc)
        .where(eq(rc.reasonCode, c.code));
      const values = {
        category: c.category,
        updatedBy: who,
        updatedAt: new Date(),
      };
      if (existing)
        await tx.update(rc).set(values).where(eq(rc.reasonCode, c.code));
      else await tx.insert(rc).values({ reasonCode: c.code, ...values });
    }
  });
  return loadReasonMap();
}
