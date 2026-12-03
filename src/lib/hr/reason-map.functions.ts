import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { saveReasonMapSchema } from "./reason-map";
import { loadReasonMap, saveReasonMap } from "@/server/reason-map.server";

// Which termination reasons count as voluntary (etc.) is shared by every
// viewer, so it lives in the app's own database.

export const getReasonMap = createServerFn({ method: "GET" }).handler(
  async () => loadReasonMap(),
);

export const saveReasonMapFn = createServerFn({ method: "POST" })
  .validator(saveReasonMapSchema)
  .handler(async ({ data }) => saveReasonMap(getRequest(), data));
