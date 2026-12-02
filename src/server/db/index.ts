import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/**
 * The app's managed PostgreSQL database. Keep this module server-only: the
 * connection URL is a runtime secret and must never enter a browser bundle.
 *
 * Tables are imported from db/schema.ts where queried. The schema is not
 * passed to drizzle(): `import * as schema` + `drizzle(pool, { schema })`
 * triggers a production-bundle crash (`__exportAll is not a function`), and
 * this app does not use the relational `db.query.*` API.
 */
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});

export const db = drizzle(pool);
export type Db = typeof db;

/** Whether this deployment has an app database configured. */
export const hasDatabase = () =>
  Boolean((process.env.DATABASE_URL ?? "").trim());
