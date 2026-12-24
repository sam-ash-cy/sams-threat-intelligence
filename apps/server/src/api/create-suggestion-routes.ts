import { suggestionRequestSchema, suggestionResponseSchema } from "@sti/core";
import { type Database, saveSuggestion } from "@sti/db";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { readJson } from "../admin/add-admin-review-routes.ts";
import { apiErrorResponse } from "./api-error-response.ts";
import { limitRequestsPerIp, type RateLimitSettings } from "./limit-requests-per-ip.ts";

/** Most Suggestions one client may send per minute (ADR-0022: rate-limited). */
export const SUGGESTIONS_PER_MINUTE = 3;

/**
 * `POST /api/suggestions` (ADR-0015, ADR-0067), the one public write: a
 * Visitor's Suggestion for the Admin's review queue. JSON only, so another
 * site's form cannot post here without a CORS preflight; small bodies; a
 * spam trap; never cached. Nothing about the sender is kept.
 */
export function createSuggestionRoutes(db: Database, rateLimit: RateLimitSettings) {
  const routes = new Hono();
  const clock = rateLimit.now ?? Date.now;

  routes.use(async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  routes.use(
    limitRequestsPerIp(
      db,
      { ...rateLimit, requestsPerMinute: SUGGESTIONS_PER_MINUTE },
      "suggestions",
    ),
  );
  routes.use(
    bodyLimit({ maxSize: 8192, onError: (c) => apiErrorResponse(c, 400, "invalid-request") }),
  );

  routes.post("/", async (c) => {
    const body = suggestionRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) {
      const fields = [...new Set(body.error.issues.map((i) => String(i.path[0] ?? "body")))];
      return apiErrorResponse(c, 400, "invalid-request", fields);
    }
    const { website, ...suggestion } = body.data;
    // Only a bot fills the hidden field: answer as if received, keep nothing.
    if (website !== "") return c.json(suggestionResponseSchema.encode({ result: "received" }));
    const saved = await saveSuggestion(db, suggestion, new Date(clock()));
    if (saved.result === "unknown-product") {
      return apiErrorResponse(c, 400, "invalid-request", ["productSlug"]);
    }
    if (saved.result === "queue-full") {
      c.header("Retry-After", "3600");
      return apiErrorResponse(c, 429, "rate-limited");
    }
    return c.json(suggestionResponseSchema.encode(saved));
  });

  return routes;
}
