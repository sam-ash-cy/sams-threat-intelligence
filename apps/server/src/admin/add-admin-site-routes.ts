import { adminSiteNameRequestSchema, adminSiteSettingsSchema, checkLogo } from "@sti/core";
import { type Database, saveSiteLogo, saveSiteName } from "@sti/db";
import type { Context, Hono } from "hono";
import { apiErrorResponse } from "../api/api-error-response.ts";
import type { SiteIdentityStore } from "../site/site-identity-store.ts";
import { readJson } from "./add-admin-review-routes.ts";
import type { AdminEnv } from "./create-admin-routes.ts";

/**
 * The Admin's site name and logo, added after the guard in `createAdminRoutes`.
 * A field an env variable sets is locked: its writes get a 409 `locked`.
 *
 *   GET    /site-settings        what the Admin set, what env locks, and what shows
 *   PUT    /site-settings/name   { name } or { name: null } for the default
 *   PUT    /site-settings/logo   the PNG, WebP or SVG file as the body
 *   DELETE /site-settings/logo   back to the default logo
 */
export function addAdminSiteRoutes(
  admin: Hono<AdminEnv>,
  db: Database,
  store: SiteIdentityStore,
  clock: () => number,
) {
  const answer = async (c: Context<AdminEnv>) => {
    const shown = await store.current();
    return c.json(
      adminSiteSettingsSchema.encode({
        name: shown.stored.name,
        hasLogo: shown.stored.logo !== null,
        nameFromEnv: store.fromEnv.name !== undefined,
        logoFromEnv: store.fromEnv.logo !== undefined,
        shown: shown.identity,
      }),
    );
  };
  admin.get("/site-settings", answer);

  admin.put("/site-settings/name", async (c) => {
    if (store.fromEnv.name !== undefined) return apiErrorResponse(c, 409, "locked", ["name"]);
    const body = adminSiteNameRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request", ["name"]);
    await saveSiteName(db, body.data.name, new Date(clock()));
    store.refresh();
    return answer(c);
  });

  admin.put("/site-settings/logo", async (c) => {
    if (store.fromEnv.logo !== undefined) return apiErrorResponse(c, 409, "locked", ["logo"]);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const checked = checkLogo(bytes);
    if (!checked.ok) return apiErrorResponse(c, 400, "invalid-request", ["logo"]);
    await saveSiteLogo(db, { type: checked.type, bytes }, new Date(clock()));
    store.refresh();
    return answer(c);
  });

  admin.delete("/site-settings/logo", async (c) => {
    if (store.fromEnv.logo !== undefined) return apiErrorResponse(c, 409, "locked", ["logo"]);
    await saveSiteLogo(db, null, new Date(clock()));
    store.refresh();
    return answer(c);
  });
}
