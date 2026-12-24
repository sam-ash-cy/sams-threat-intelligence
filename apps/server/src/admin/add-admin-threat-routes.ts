import {
  adminAssessedRelationListSchema,
  adminAssessedRelationRemoveSchema,
  adminAssessedRelationRequestSchema,
  adminThreatLinkCandidateListSchema,
  adminThreatLinkDecisionRequestSchema,
} from "@sti/core";
import {
  type Database,
  decideThreatLink,
  readAssessedRelations,
  readThreatLinkCandidates,
  removeAssessedRelation,
  saveAssessedRelation,
} from "@sti/db";
import type { Hono } from "hono";
import { apiErrorResponse } from "../api/api-error-response.ts";
import { readJson } from "./add-admin-review-routes.ts";
import type { AdminEnv } from "./create-admin-routes.ts";

/**
 * The Admin's threat profile routes (ADR-0052): `assessed` relations and the
 * review queue of profile mentions, added after the guard in
 * `createAdminRoutes`, so each needs the session and each write the CSRF
 * token. Every write records an `admin_audit` row. Paths and bodies are in
 * `admin-threat-review-api.ts`.
 */
export function addAdminThreatRoutes(admin: Hono<AdminEnv>, db: Database, clock: () => number) {
  admin.get("/threat-relations", async (c) =>
    c.json(adminAssessedRelationListSchema.encode({ items: await readAssessedRelations(db) })),
  );

  admin.post("/threat-relations", async (c) => {
    const body = adminAssessedRelationRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const saved = await saveAssessedRelation(db, { ...body.data, now: new Date(clock()) });
    return saved ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });

  admin.post("/threat-relations/remove", async (c) => {
    const body = adminAssessedRelationRemoveSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const removed = await removeAssessedRelation(db, { ...body.data, now: new Date(clock()) });
    return removed ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });

  admin.get("/review/threat-links", async (c) =>
    c.json(
      adminThreatLinkCandidateListSchema.encode({ items: await readThreatLinkCandidates(db) }),
    ),
  );

  admin.post("/review/threat-links", async (c) => {
    const body = adminThreatLinkDecisionRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const decided = await decideThreatLink(db, { ...body.data, now: new Date(clock()) });
    return decided ? c.body(null, 204) : apiErrorResponse(c, 404, "not-found");
  });
}
