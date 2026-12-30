import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { loadPtoPayload } from "@/server/pto.server";

// PTO balances and usage, read live as the signed-in user.
export const getPtoData = createServerFn({ method: "GET" }).handler(async () =>
  loadPtoPayload(getRequest()),
);
