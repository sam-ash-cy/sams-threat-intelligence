import { z } from "zod";
import { DAY_MS } from "../domain/dates-and-times.ts";
import { MATCH_DECISIONS } from "../domain/identifier.ts";
import { COVERAGE_STATUSES, ROUTES, SOURCE_SKIP_KINDS } from "../domain/source.ts";
import { MAX_SKIP_KEY_LENGTH } from "../sources/check-source-skip.ts";
import {
  advisoryIdSchema,
  isoDateTime,
  pageLimitSchema,
  pageOffsetSchema,
  searchTextSchema,
  slugSchema,
  sourceIdSchema,
} from "./api-fields.ts";
import { sourceTermsSchema } from "./source-api.ts";

/**
 * The Admin area's review queue, Sources and audit log,
 * all under `/api/admin`, behind the session and CSRF token.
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
      /** A "Sync now" of it waits for its turn. */
      queued: z.boolean(),
      /** Its terms and their review status; null for a Source no longer run. */
      terms: sourceTermsSchema.nullable(),
    }),
  ),
});
export type AdminSourceList = z.output<typeof adminSourceListSchema>;

/** `POST /api/admin/sources/:id/sync` answers at once; the Sync runs in the background, `queued` until there is room. */
export const adminSyncStartSchema = z.strictObject({
  result: z.enum(["started", "queued", "already-running"]),
});
export type AdminSyncStart = z.output<typeof adminSyncStartSchema>;

/** A day in a query string, `YYYY-MM-DD`, as midnight UTC. */
const queryDay = z.iso.date().pipe(z.coerce.date());

/** The date range of an Admin log query: `from` and `to` are whole days, both included. */
export const adminLogRangeSchema = z.object({ from: queryDay.optional(), to: queryDay.optional() });

/** The end of a range's last day, for a `<` comparison: `to` plus one day. */
export const endOfDay = (day: Date | undefined) =>
  day === undefined ? undefined : new Date(day.getTime() + DAY_MS);

/** The most rows an Admin queue loads whole, to page and filter in the browser. */
export const ADMIN_QUEUE_MAX = 1000;

/** `GET /api/admin/audit` query: one page, by action, target text and date range. */
export const adminAuditQuerySchema = adminLogRangeSchema.extend({
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
  action: z
    .string()
    .max(100)
    .regex(/^[a-z-]+\.[a-z-]+$/)
    .optional(),
  q: searchTextSchema.optional(),
});
export type AdminAuditQuery = z.output<typeof adminAuditQuerySchema>;

/** `GET /api/admin/audit`: one page of the Admin writes, newest first. */
export const adminAuditListSchema = z.strictObject({
  /** How many pass the filters, over every page. */
  total: z.number().int().min(0),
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

/** `GET /api/admin/review/merge-conflicts`: CVE IDs the rebuild refused to merge. */
export const adminMergeConflictListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      /** The conflict's name: its CVE IDs, sorted, joined by spaces. */
      key: z.string(),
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

/** `GET /api/admin/review/source-skips`: days and records Syncs left out. */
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
export type AdminSourceSkip = AdminSourceSkipList["items"][number];

/** `POST /api/admin/review/merge-conflicts/resolve` and `/dismiss`: one conflict, by its key. */
export const adminMergeConflictActionRequestSchema = z.strictObject({
  key: z.string().min(1).max(10_000),
});

/** `POST /api/admin/review/source-skips/resolve` and `/dismiss`: one skip. */
export const adminSourceSkipActionRequestSchema = z.strictObject({
  sourceId: sourceIdSchema,
  kind: z.enum(SOURCE_SKIP_KINDS),
  key: z.string().min(1).max(MAX_SKIP_KEY_LENGTH),
});

/** A zero-day label's proof: who said it was exploited before a fix, when, and where. */
export const zeroDayProofSchema = z.strictObject({
  // https only: it is shown as a public link.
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
