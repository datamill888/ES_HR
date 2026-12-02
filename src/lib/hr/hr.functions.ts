import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { loadHrPayload } from "@/server/hr.server";

// All HR data for the command center, read live from Catalog_HR as the
// signed-in user (their Incorta row security applies). Never cached across
// users: TanStack Query caches it per browser only.
export const getHrData = createServerFn({ method: "GET" }).handler(async () => {
  return loadHrPayload(getRequest());
});
