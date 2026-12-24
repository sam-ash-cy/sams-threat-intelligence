import { z } from "zod";
import { MATCH_DECISIONS } from "../domain/identifier.ts";
import { COVERAGE_STATUSES, ROUTES } from "../domain/source.ts";
import { advisoryIdSchema, isoDateTime, slugSchema } from "./api-fields.ts";

/**
 * The Admin area's review queue, Sources and audit log (ADR-0051, ADR-0063),
 * all under `/api/admin`, behind the session and CSRF token (ADR-0022).
 */

/** `GET /api/admin/review/matches`: possible Matches waiting for a decision. */
export const adminPossibleMatchListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      advisoryDisplayId: z.string(),
      advisoryTitle: z.string(),
      productSlug: z.string(),
      productName: z.string(),
      matchedAt: isoDateTime,
    }),
  ),
});
export type AdminPossibleMatchList = z.output<typeof adminPossibleMatchListSchema>;

/** `POST /api/admin/review/matches`: confirm or reject one possible Match. */
export const adminMatchDecisionRequestSchema = z.strictObject({
  advisoryDisplayId: advisoryIdSchema,
  productSlug: slugSchema,
  decision: z.enum(MATCH_DECISIONS),
});
export type AdminMatchDecisionRequest = z.output<typeof adminMatchDecisionRequestSchema>;

/** `GET /api/admin/review/decisions`: the latest decisions, newest first, to undo one. */
export const adminMatchDecisionListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      advisoryDisplayId: z.string(),
      productSlug: z.string(),
      decision: z.enum(MATCH_DECISIONS),
      decidedAt: isoDateTime,
    }),
  ),
});
export type AdminMatchDecisionList = z.output<typeof adminMatchDecisionListSchema>;

/** `POST /api/admin/review/decisions/undo`: forget one decision; the Match is possible again. */
export const adminMatchDecisionUndoRequestSchema = z.strictObject({
  advisoryDisplayId: advisoryIdSchema,
  productSlug: slugSchema,
});
export type AdminMatchDecisionUndoRequest = z.output<typeof adminMatchDecisionUndoRequestSchema>;

/** `GET /api/admin/sources`: each Source's health, with when its failures began. */
export const adminSourceListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.string(),
      route: z.enum(ROUTES),
      status: z.enum(COVERAGE_STATUSES).nullable(),
      lastAttemptAt: isoDateTime.nullable(),
      lastSuccessAt: isoDateTime.nullable(),
      lastError: z.string().nullable(),
      failingSince: isoDateTime.nullable(),
      syncing: z.boolean(),
    }),
  ),
});
export type AdminSourceList = z.output<typeof adminSourceListSchema>;

/** `POST /api/admin/sources/:id/sync` answers at once; the Sync runs on (ADR-0063). */
export const adminSyncStartSchema = z.strictObject({
  result: z.enum(["started", "already-running"]),
});
export type AdminSyncStart = z.output<typeof adminSyncStartSchema>;

/** `GET /api/admin/audit`: the latest Admin writes, newest first. */
export const adminAuditListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.number().int(),
      at: isoDateTime,
      action: z.string(),
      target: z.string(),
      before: z.unknown(),
      after: z.unknown(),
    }),
  ),
});
export type AdminAuditList = z.output<typeof adminAuditListSchema>;
