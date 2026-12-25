import {
  adminSignInListSchema,
  adminSignInQuerySchema,
  adminSignInSummarySchema,
  endOfDay,
} from "@sti/core";
import { type Database, readAdminSignInSummary, readAdminSignIns, sessionRefOf } from "@sti/db";
import type { Hono } from "hono";
import { apiErrorResponse } from "../api/api-error-response.ts";
import type { AdminEnv } from "./create-admin-routes.ts";

/**
 * The Admin-only sign-in log:
 *
 *   GET /sign-ins          one page, by event, IP text, country and date range
 *   GET /sign-ins/summary  the sign-in before this session's, and failures since
 */
export function addAdminSignInRoutes(admin: Hono<AdminEnv>, db: Database) {
  admin.get("/sign-ins", async (c) => {
    const query = adminSignInQuerySchema.safeParse(c.req.query());
    if (!query.success) return apiErrorResponse(c, 400, "invalid-request");
    const page = await readAdminSignIns(db, { ...query.data, to: endOfDay(query.data.to) });
    return c.json(adminSignInListSchema.encode(page));
  });

  admin.get("/sign-ins/summary", async (c) => {
    const ref = sessionRefOf(c.get("adminSession").idHash);
    return c.json(adminSignInSummarySchema.encode(await readAdminSignInSummary(db, ref)));
  });
}
