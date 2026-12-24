import {
  adminAuditListSchema,
  adminMatchDecisionListSchema,
  adminMatchDecisionRequestSchema,
  adminMatchDecisionUndoRequestSchema,
  adminMergeConflictListSchema,
  adminPossibleMatchListSchema,
  adminSourceListSchema,
  adminSourceSkipListSchema,
  adminSuggestionDecisionRequestSchema,
  adminSuggestionListSchema,
  adminSyncStartSchema,
  adminZeroDayLabelListSchema,
  adminZeroDayLabelRemoveRequestSchema,
  adminZeroDayLabelRequestSchema,
  sourceIdSchema,
} from "@sti/core";
import {
  type Database,
  decidePossibleMatch,
  decideSuggestion,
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
  removeZeroDayLabel,
  setZeroDayLabel,
  undoMatchDecision,
} from "@sti/db";
import { readSourcesToRun, type ServerSyncs } from "@sti/sync";
import type { Hono } from "hono";
import { apiErrorResponse } from "../api/api-error-response.ts";
import type { AdminEnv } from "./create-admin-routes.ts";

/** One "Sync now" per Source per minute (ADR-0063). */
const SYNC_NOW_GAP_MS = 60_000;
/** At most this many "Sync now" presses per Admin session per hour (ADR-0063). */
export const SYNC_NOW_PER_SESSION_PER_HOUR = 20;

/**
 * The Admin-only review queue, Sources and audit log (ADR-0051, ADR-0063),
 * added after the guard in `createAdminRoutes`, so each needs the session and
 * each write the CSRF token. Every write records an `admin_audit` row.
 *
 *   GET  /review/matches        possible Matches waiting for a decision
 *   POST /review/matches        { advisoryDisplayId, productSlug, decision }
 *   GET  /review/decisions      the latest decisions, to undo one
 *   POST /review/decisions/undo { advisoryDisplayId, productSlug }
 *   GET  /review/merge-conflicts  CVE IDs the rebuild refused to merge, read-only
 *   GET  /review/source-skips     days and records Syncs left out, read-only
 *   GET  /review/zero-days        every zero-day label
 *   POST /review/zero-days        { advisoryDisplayId, proofUrl, statedBy, statedOn }
 *   POST /review/zero-days/remove { advisoryDisplayId }
 *   GET  /review/suggestions    Visitors' Suggestions waiting, oldest first
 *   POST /review/suggestions    { id, decision: accepted | rejected }
 *   GET  /sources               each Source's health, with `failingSince` and its terms
 *   POST /sources/:id/sync      starts a Sync, answers { result } at once
 *   GET  /audit                 the latest Admin writes
 */
export function addAdminReviewRoutes(
  admin: Hono<AdminEnv>,
  db: Database,
  syncs: Pick<ServerSyncs, "syncSourceNow"> | undefined,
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

  admin.get("/review/source-skips", async (c) =>
    c.json(adminSourceSkipListSchema.encode({ items: await readAllSourceSkips(db) })),
  );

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

  admin.get("/sources", async (c) => {
    const [health, toRun] = await Promise.all([
      readSourceHealth(db, new Date(clock())),
      readSourcesToRun(db),
    ]);
    const termsFor = new Map(toRun.map((s) => [s.id, s.terms]));
    // The terms schema keeps only the fields it names.
    const items = health.map((h) => ({
      ...adminSourceRow(h),
      terms: termsFor.get(h.sourceId) ?? null,
    }));
    return c.json(adminSourceListSchema.encode({ items }));
  });

  // shortcut: limits are per process, in memory; fine for one server (ADR-0023), shared store if it scales out.
  const lastStartBySource = new Map<string, number>();
  const pressesBySession = new Map<string, { hour: number; count: number }>();
  admin.post("/sources/:id/sync", async (c) => {
    const sourceId = sourceIdSchema.safeParse(c.req.param("id"));
    if (!sourceId.success) return apiErrorResponse(c, 400, "invalid-request");
    const id = sourceId.data;
    const now = clock();

    const session = c.get("adminSession").idHash;
    const hour = Math.floor(now / 3_600_000);
    const presses = pressesBySession.get(session);
    const count = presses?.hour === hour ? presses.count : 0;
    const last = lastStartBySource.get(id);
    if (
      count >= SYNC_NOW_PER_SESSION_PER_HOUR ||
      (last !== undefined && now - last < SYNC_NOW_GAP_MS)
    ) {
      c.header("Retry-After", String(Math.ceil(SYNC_NOW_GAP_MS / 1000)));
      return apiErrorResponse(c, 429, "rate-limited");
    }
    // Reserve the slot before any await, so presses sent together cannot all pass.
    lastStartBySource.set(id, now);
    pressesBySession.set(session, { hour, count: count + 1 });
    for (const [key, value] of pressesBySession) {
      if (value.hour !== hour) pressesBySession.delete(key);
    }
    const release = () => {
      if (last === undefined) lastStartBySource.delete(id);
      else lastStartBySource.set(id, last);
      const mine = pressesBySession.get(session);
      if (mine?.hour === hour) mine.count -= 1;
    };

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
      release();
      await audit("already-running");
      return c.json(adminSyncStartSchema.encode({ result: "already-running" }));
    }
    const started = await syncs?.syncSourceNow(id);
    if (started === undefined) {
      release();
      return apiErrorResponse(c, 404, "not-found");
    }
    const auditId = await audit("started");
    // The outcome, once known: only the runner's result word, never upstream text (ADR-0022).
    void started.done
      .then((outcome) => recordAdminAuditOutcome(db, auditId, { result: outcome.result }))
      .catch((error: unknown) => {
        console.error(`Admin Sync of ${id} could not be logged (${(error as Error).name})`);
      });
    return c.json(adminSyncStartSchema.encode({ result: "started" }));
  });

  admin.get("/audit", async (c) =>
    c.json(adminAuditListSchema.encode({ items: await readAdminAudit(db) })),
  );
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
