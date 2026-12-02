import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { saveBoardUpdateSchema } from "./board-update";
import {
  loadBoardUpdate,
  loadRevision,
  saveBoardUpdate,
} from "@/server/board-update.server";

// Board Update notes live in the app's own database (shared by every viewer),
// not in Incorta. Every save is a new dated revision.

export const getBoardUpdate = createServerFn({ method: "GET" }).handler(
  async () => loadBoardUpdate(),
);

export const getBoardRevision = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => loadRevision(data.id));

export const saveBoardUpdateFn = createServerFn({ method: "POST" })
  .validator(saveBoardUpdateSchema)
  .handler(async ({ data }) => saveBoardUpdate(getRequest(), data));
