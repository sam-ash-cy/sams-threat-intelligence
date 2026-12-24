import { clientErrorRequestSchema } from "@sti/core";
import type { Database } from "@sti/db";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { readJson } from "../admin/add-admin-review-routes.ts";
import { requestLog } from "../logging/log-requests.ts";
import { apiErrorResponse } from "./api-error-response.ts";
import { limitRequestsPerIp, type RateLimitSettings } from "./limit-requests-per-ip.ts";

/** Most website errors one client may report per minute. */
export const CLIENT_ERRORS_PER_MINUTE = 10;

/**
 * `POST /api/client-errors` (ADR-0072): the website reports an error from a
 * Visitor's browser. It is logged at error level, so error reporting gets it
 * too. JSON only, small, rate-limited per IP; nothing about the sender is kept.
 */
export function createClientErrorRoutes(db: Database, rateLimit: RateLimitSettings) {
  const routes = new Hono();
  routes.use(
    limitRequestsPerIp(
      db,
      { ...rateLimit, requestsPerMinute: CLIENT_ERRORS_PER_MINUTE },
      "client-errors",
    ),
  );
  routes.use(
    bodyLimit({ maxSize: 8192, onError: (c) => apiErrorResponse(c, 400, "invalid-request") }),
  );

  routes.post("/", async (c) => {
    const body = clientErrorRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const { kind, message, stack, path } = body.data;
    requestLog(c).error("Website error", {
      component: "website",
      kind,
      page: path,
      error: { name: "WebsiteError", message, ...(stack === undefined ? {} : { stack }) },
    });
    c.header("Cache-Control", "no-store");
    return c.body(null, 204);
  });

  return routes;
}
