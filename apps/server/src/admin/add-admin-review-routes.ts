import {
  adminAuditListSchema,
  adminAuditQuerySchema,
  adminMatchDecisionListSchema,
  adminMatchDecisionRequestSchema,
  adminMatchDecisionUndoRequestSchema,
  adminMergeConflictActionRequestSchema,
  adminMergeConflictListSchema,
  adminPossibleMatchListSchema,
  adminSourceListSchema,
  adminSourceSkipActionRequestSchema,
  adminSourceSkipListSchema,
  adminSuggestionBulkRejectRequestSchema,
  adminSuggestionBulkRejectResponseSchema,
  adminSuggestionDecisionRequestSchema,
  adminSuggestionListSchema,
  adminSyncStartSchema,
  adminZeroDayLabelListSchema,
  adminZeroDayLabelRemoveRequestSchema,
  adminZeroDayLabelRequestSchema,
  endOfDay,
  HOUR_MS,
  sourceIdSchema,
} from "@sti/core";
import {
  countRateLimitHit,
  type Database,
  decidePossibleMatch,
  decideSuggestion,
  dismissMergeConflict,
  dismissSourceSkip,
  readAdminAudit,
  readAllSourceSkips,
  readMatchDecisions,
  readMergeConflicts,
  readPossibleMatches,
  readSourceHealth,
  readWaitingSuggestions,
  readZeroDayLabels,
  recordAdminAudit,
  recordAdminAuditOutcome,
  rejectSuggestions,
  removeZeroDayLabel,
  resolveMergeConflict,
  resolveSourceSkip,
  setZeroDayLabel,
  takeBackRateLimitHit,
  undoMatchDecision,
} from "@sti/db";
import { readSourcesToRun, type ServerSyncs } from "@sti/sync";
import type { Hono } from "hono";
import { apiErrorResponse } from "../api/api-error-response.ts";
import { requestLog } from "../logging/log-requests.ts";
import type { AdminEnv } from "./create-admin-routes.ts";

/** One "Sync now" per Source per minute. */
const SYNC_NOW_GAP_MS = 60_000;
/** At most this many "Sync now" presses per Admin session per hour. */
export const SYNC_NOW_PER_SESSION_PER_HOUR = 20;

/**
 * The Admin-only review queue, Sources and audit log,
 * added after the guard in `createAdminRoutes`, so each needs the session and
 * each write the CSRF token. Every write records an `admin_audit` row.
 *
 *   GET  /review/matches        possible Matches waiting for a decision
 *   POST /review/matches        { advisoryDisplayId, productSlug, decision }
 *   GET  /review/decisions      the latest decisions, to undo one
 *   POST /review/decisions/undo { advisoryDisplayId, productSlug }
 *   GET  /review/merge-conflicts  CVE IDs the rebuild refused to merge, not dismissed
 *   POST /review/merge-conflicts/resolve  { key }: merge its records again at the next rebuild
 *   POST /review/merge-conflicts/dismiss  { key }: hide it until it changes
 *   GET  /review/source-skips     days and records Syncs left out, not dismissed
 *   POST /review/source-skips/resolve  { sourceId, kind, key }: delete it
 *   POST /review/source-skips/dismiss  { sourceId, kind, key }: hide it until its reason changes
 *   GET  /review/zero-days        every zero-day label
 *   POST /review/zero-days        { advisoryDisplayId, proofUrl, statedBy, statedOn }
 *   POST /review/zero-days/remove { advisoryDisplayId }
 *   GET  /review/suggestions    Visitors' Suggestions waiting, oldest first
 *   POST /review/suggestions    { id, decision: accepted | rejected }
 *   POST /review/suggestions/reject  { ids }: reject up to 100 at once
 *   GET  /sources               each Source's health, with `failingSince` and its terms
 *   POST /sources/:id/sync      starts a Sync, answers { result } at once
 *   GET  /audit                 one page of Admin writes, by action, target and date
 */
export function addAdminReviewRoutes(
  admin: Hono<AdminEnv>,
  db: Database,
  syncs: Pick<ServerSyncs, "syncSourceNow" | "askedRuns"> | undefined,
  clock: () => number,
) {
  admin.get("/review/matches", async (c) =>
    c.json(adminPossibleMatchListSchema.encode({ items: await readPossibleMatches(db) })),
  );

  admin.post("/review/matches", async (c) => {
    const body = adminMatchDecisionRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const decided = await decidePossibleMatch(db, { ...body.data, now: new Date(clock()) });
    return decided ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });

  admin.get("/review/decisions", async (c) =>
    c.json(adminMatchDecisionListSchema.encode({ items: await readMatchDecisions(db) })),
  );

  admin.post("/review/decisions/undo", async (c) => {
    const body = adminMatchDecisionUndoRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const undone = await undoMatchDecision(db, { ...body.data, now: new Date(clock()) });
    return undone ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });

  admin.get("/review/merge-conflicts", async (c) =>
    c.json(adminMergeConflictListSchema.encode({ items: await readMergeConflicts(db) })),
  );

  for (const [action, act] of [
    ["resolve", resolveMergeConflict],
    ["dismiss", dismissMergeConflict],
  ] as const) {
    admin.post(`/review/merge-conflicts/${action}`, async (c) => {
      const body = adminMergeConflictActionRequestSchema.safeParse(await readJson(c.req.raw));
      if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
      const done = await act(db, { key: body.data.key, now: new Date(clock()) });
      return done ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
    });
  }

  admin.get("/review/source-skips", async (c) =>
    c.json(adminSourceSkipListSchema.encode({ items: await readAllSourceSkips(db) })),
  );

  for (const [action, act] of [
    ["resolve", resolveSourceSkip],
    ["dismiss", dismissSourceSkip],
  ] as const) {
    admin.post(`/review/source-skips/${action}`, async (c) => {
      const body = adminSourceSkipActionRequestSchema.safeParse(await readJson(c.req.raw));
      if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
      const done = await act(db, { ...body.data, now: new Date(clock()) });
      return done ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
    });
  }

  admin.get("/review/zero-days", async (c) =>
    c.json(adminZeroDayLabelListSchema.encode({ items: await readZeroDayLabels(db) })),
  );

  admin.post("/review/zero-days", async (c) => {
    const body = adminZeroDayLabelRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const set = await setZeroDayLabel(db, body.data, new Date(clock()));
    return set ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });

  admin.post("/review/zero-days/remove", async (c) => {
    const body = adminZeroDayLabelRemoveRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const removed = await removeZeroDayLabel(db, body.data.advisoryDisplayId, new Date(clock()));
    return removed ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });

  admin.get("/review/suggestions", async (c) =>
    c.json(adminSuggestionListSchema.encode({ items: await readWaitingSuggestions(db) })),
  );

  admin.post("/review/suggestions", async (c) => {
    const body = adminSuggestionDecisionRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const decided = await decideSuggestion(db, { ...body.data, now: new Date(clock()) });
    return decided ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });

  admin.post("/review/suggestions/reject", async (c) => {
    const body = adminSuggestionBulkRejectRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const rejected = await rejectSuggestions(db, { ids: body.data.ids, now: new Date(clock()) });
    return c.json(adminSuggestionBulkRejectResponseSchema.encode({ rejected }));
  });

  admin.get("/sources", async (c) => {
    // Read before the health: a Source starting in between still counts as not ended.
    const asked = syncs?.askedRuns();
    const [health, toRun] = await Promise.all([
      readSourceHealth(db, new Date(clock())),
      readSourcesToRun(db),
    ]);
    const termsFor = new Map(toRun.map((s) => [s.id, s.terms]));
    // The terms schema keeps only the fields it names.
    const items = health.map((h) => ({
      ...adminSourceRow(h),
      syncing: h.syncing || asked?.get(h.sourceId) === "running",
      queued: asked?.get(h.sourceId) === "waiting",
      terms: termsFor.get(h.sourceId) ?? null,
    }));
    return c.json(adminSourceListSchema.encode({ items }));
  });

  // Counted in Postgres, so every server instance shares the limits.
  admin.post("/sources/:id/sync", async (c) => {
    const sourceId = sourceIdSchema.safeParse(c.req.param("id"));
    if (!sourceId.success) return apiErrorResponse(c, 400, "invalid-request");
    const id = sourceId.data;
    const now = clock();

    // Each press reserves its slot in one statement, so presses sent together cannot all pass.
    const sessionKey = `sync-now-session:${c.get("adminSession").idHash}`;
    const sourceKey = `sync-now-source:${id}`;
    const presses = await countRateLimitHit(db, sessionKey, HOUR_MS, now);
    const sourcePresses = await countRateLimitHit(db, sourceKey, SYNC_NOW_GAP_MS, now);
    const release = async () => {
      await takeBackRateLimitHit(db, sessionKey);
      await takeBackRateLimitHit(db, sourceKey);
    };
    if (presses.count > SYNC_NOW_PER_SESSION_PER_HOUR || sourcePresses.count > 1) {
      await release();
      c.header("Retry-After", String(Math.ceil(SYNC_NOW_GAP_MS / 1000)));
      return apiErrorResponse(c, 429, "rate-limited");
    }

    const health = (await readSourceHealth(db, new Date(now))).find((s) => s.sourceId === id);
    const audit = (result: string) =>
      recordAdminAudit(db, {
        at: new Date(now),
        action: "source.sync",
        target: id,
        before: null,
        after: { result },
      });
    if (health?.syncing === true) {
      await release();
      await audit("already-running");
      return c.json(adminSyncStartSchema.encode({ result: "already-running" }));
    }
    let started: Awaited<ReturnType<ServerSyncs["syncSourceNow"]>> | undefined;
    try {
      started = await syncs?.syncSourceNow(id);
    } catch (error) {
      // A press that failed to start still leaves its row, so no Admin write goes unrecorded.
      await release();
      await audit("failed-to-start");
      throw error;
    }
    if (started === undefined) {
      await release();
      return apiErrorResponse(c, 404, "not-found");
    }
    const result = started.queued ? "queued" : "started";
    const auditId = await audit(result);
    const log = requestLog(c);
    // The outcome, once known: only the runner's result word, never upstream text.
    void started.done
      .then((outcome) => recordAdminAuditOutcome(db, auditId, { result: outcome.result }))
      .catch((error: unknown) => {
        log.error("Admin Sync outcome not saved to the audit log", { sourceId: id, error });
      });
    return c.json(adminSyncStartSchema.encode({ result }));
  });

  admin.get("/audit", async (c) => {
    const query = adminAuditQuerySchema.safeParse(c.req.query());
    if (!query.success) return apiErrorResponse(c, 400, "invalid-request");
    const { q, to, ...rest } = query.data;
    const page = await readAdminAudit(db, { ...rest, target: q, to: endOfDay(to) });
    return c.json(adminAuditListSchema.encode(page));
  });
}

function adminSourceRow(h: Awaited<ReturnType<typeof readSourceHealth>>[number]) {
  return {
    id: h.sourceId,
    route: h.route,
    status: h.status,
    lastAttemptAt: h.lastAttemptAt,
    lastSuccessAt: h.lastSuccessAt,
    lastError: h.lastError,
    failingSince: h.failingSince,
    syncing: h.syncing,
  };
}

/** A JSON body, or null for any other content type or broken JSON. */
export async function readJson(request: Request): Promise<unknown> {
  const isJson = request.headers.get("content-type")?.split(";")[0]?.trim() === "application/json";
  return isJson ? await request.json().catch(() => null) : null;
}
