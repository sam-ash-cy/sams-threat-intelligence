import { z } from "zod";
import { MATCH_DECISIONS } from "../domain/identifier.ts";
import { COVERAGE_STATUSES, ROUTES, SOURCE_SKIP_KINDS } from "../domain/source.ts";
import { advisoryIdSchema, isoDateTime, slugSchema } from "./api-fields.ts";
import { sourceTermsSchema } from "./source-api.ts";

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
      /** Why it matched: the Product's keyword found in the Advisory's text, if still known. */
      matchedKeyword: z.string().nullable(),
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
      /** Its terms and their review status (ADR-0043); null for a Source no longer run. */
      terms: sourceTermsSchema.nullable(),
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

/** `GET /api/admin/review/merge-conflicts`: CVE IDs the rebuild refused to merge (ADR-0026). */
export const adminMergeConflictListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      cveIds: z.array(z.string()),
      sharedAliases: z.array(z.string()),
      recordCount: z.number().int(),
      heldBackCount: z.number().int(),
      firstDetectedAt: isoDateTime,
      updatedAt: isoDateTime,
    }),
  ),
});
export type AdminMergeConflictList = z.output<typeof adminMergeConflictListSchema>;

/** `GET /api/admin/review/source-skips`: days and records Syncs left out (ADR-0024). */
export const adminSourceSkipListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      sourceId: z.string(),
      kind: z.enum(SOURCE_SKIP_KINDS),
      key: z.string(),
      reason: z.string(),
      firstSeenAt: isoDateTime,
      lastSeenAt: isoDateTime,
    }),
  ),
});
export type AdminSourceSkipList = z.output<typeof adminSourceSkipListSchema>;

/** A zero-day label's proof: who said it was exploited before a fix, when, and where (ADR-0047). */
export const zeroDayProofSchema = z.strictObject({
  // https only: it is shown as a public link (ADR-0022).
  proofUrl: z.url({ protocol: /^https$/, hostname: z.regexes.domain }).max(2000),
  statedBy: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[^\p{Cc}]+$/u, "must be plain text"),
  statedOn: z.iso.date(),
});

/** `POST /api/admin/review/zero-days`: set or replace an Advisory's zero-day label. */
export const adminZeroDayLabelRequestSchema = zeroDayProofSchema.extend({
  advisoryDisplayId: advisoryIdSchema,
});
export type AdminZeroDayLabelRequest = z.output<typeof adminZeroDayLabelRequestSchema>;

/** `POST /api/admin/review/zero-days/remove`: take an Advisory's label off. */
export const adminZeroDayLabelRemoveRequestSchema = z.strictObject({
  advisoryDisplayId: advisoryIdSchema,
});
export type AdminZeroDayLabelRemoveRequest = z.output<typeof adminZeroDayLabelRemoveRequestSchema>;

/** `GET /api/admin/review/zero-days`: every label. */
export const adminZeroDayLabelListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      advisoryDisplayId: z.string(),
      proofUrl: z.string(),
      statedBy: z.string(),
      statedOn: z.string(),
      labelledAt: isoDateTime,
      /** The display ID of the Advisory it is shown on now; null when none has that ID. */
      shownOn: z.string().nullable(),
    }),
  ),
});
export type AdminZeroDayLabelList = z.output<typeof adminZeroDayLabelListSchema>;
