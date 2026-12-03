import { z } from "zod";

import { REASON_CATEGORIES, type ReasonMap } from "./shared";

export interface ReasonMapState {
  available: boolean;
  error: string | null;
  /** Only the codes users re-categorized. */
  map: ReasonMap;
  changes: {
    code: string;
    category: string;
    updatedAt: string;
    updatedBy: string;
  }[];
}

export const saveReasonMapSchema = z.object({
  changes: z
    .array(
      z.object({
        code: z.string().min(1).max(200),
        /** null = back to the built-in rule. */
        category: z.enum(REASON_CATEGORIES).nullable(),
      }),
    )
    .max(500),
});
export type SaveReasonMapInput = z.infer<typeof saveReasonMapSchema>;
