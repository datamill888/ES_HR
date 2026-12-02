import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { z } from "zod";

import { loadHrPayload, loadRoster } from "@/server/hr.server";

// All HR data for the command center, read live from Catalog_HR as the
// signed-in user (their Incorta row security applies). Never cached across
// users: TanStack Query caches it per browser only.
export const getHrData = createServerFn({ method: "GET" }).handler(async () => {
  return loadHrPayload(getRequest());
});

/** Roster at a past snapshot date, for the "as of" view. */
export const getRosterAt = createServerFn({ method: "GET" })
  .validator(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
  .handler(async ({ data }) => loadRoster(getRequest(), data.date));
