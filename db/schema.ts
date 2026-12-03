/**
 * The app-owned PostgreSQL schema (Drizzle). Only data created by this app
 * lives here — never copies of Incorta query results.
 */
import { sql } from "drizzle-orm";
import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Board Update notes (the "Workforce / Staffing" box of the HR board slide).
 * Append-only: every save inserts a new revision holding the full content,
 * so the latest row is the current version and older rows are the history.
 * Restoring an old version also inserts a new row — nothing is overwritten.
 */
export const boardUpdateRevisions = pgTable("board_update_revisions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .default(sql`now()`),
  authorSub: text("author_sub").notNull(),
  authorName: text("author_name").notNull(),
  /** Reporting period the notes are for, e.g. "Q4 2026 Board". */
  period: text("period").notNull().default(""),
  /** Optional note describing the change. */
  summary: text("summary").notNull().default(""),
  /** BoardUpdateContent (see src/lib/hr/board-update.ts). */
  content: jsonb("content").notNull(),
});

/**
 * How each termination reason code counts: Voluntary, Involuntary,
 * Retirement, Other, or Excluded (not a real exit). Only codes someone has
 * re-categorized are stored; every other code keeps the built-in rule. This
 * drives voluntary turnover everywhere in the app and the board pack.
 */
export const termReasonCategories = pgTable("term_reason_categories", {
  reasonCode: text("reason_code").primaryKey(),
  category: text("category").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .default(sql`now()`),
  updatedBy: text("updated_by").notNull(),
});
