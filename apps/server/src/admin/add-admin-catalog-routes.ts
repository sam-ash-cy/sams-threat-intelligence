import {
  adminCatalogDeleteResponseSchema,
  adminCatalogEditRequestSchema,
  adminCatalogEntrySchema,
  adminCatalogPreviewResponseSchema,
  adminCatalogSaveResponseSchema,
  slugSchema,
} from "@sti/core";
import {
  type CatalogEntryKind,
  type Database,
  deleteCatalogEntry,
  previewCatalogFilters,
  readCatalogEntryYaml,
  saveCatalogEdit,
} from "@sti/db";
import type { Context, Hono } from "hono";
import { apiErrorResponse } from "../api/api-error-response.ts";
import { readJson } from "./add-admin-review-routes.ts";
import type { AdminEnv } from "./create-admin-routes.ts";

/**
 * The Admin-only Catalog editor (ADR-0051), added after the guard in
 * `createAdminRoutes`. An entry is edited as catalog-file YAML and saved into
 * the database by the `catalog:load` importer, with its validation and an
 * `admin_audit` row.
 *
 *   GET  /catalog/products/:slug     { yaml } of one Product, with its Identifiers
 *   GET  /catalog/categories/:slug   { yaml } of one Category
 *   DELETE /catalog/products/:slug   deletes it: { result: deleted | invalid }, 404 if none
 *   DELETE /catalog/categories/:slug refused while it has child Categories or Products
 *   POST /catalog                    { yaml } saves it: { result: saved | invalid }
 *   POST /catalog/preview            { yaml } counts each filter's Advisories, saving nothing
 */
export function addAdminCatalogRoutes(admin: Hono<AdminEnv>, db: Database, clock: () => number) {
  const entry = (kind: CatalogEntryKind) => async (c: Context<AdminEnv>) => {
    const slug = slugSchema.safeParse(c.req.param("slug"));
    if (!slug.success) return apiErrorResponse(c, 400, "invalid-request");
    const yaml = await readCatalogEntryYaml(db, kind, slug.data);
    if (yaml === null) return apiErrorResponse(c, 404, "not-found");
    return c.json(adminCatalogEntrySchema.encode({ yaml }));
  };
  admin.get("/catalog/products/:slug", entry("product"));
  admin.get("/catalog/categories/:slug", entry("category"));

  const remove = (kind: CatalogEntryKind) => async (c: Context<AdminEnv>) => {
    const slug = slugSchema.safeParse(c.req.param("slug"));
    if (!slug.success) return apiErrorResponse(c, 400, "invalid-request");
    const deleted = await deleteCatalogEntry(db, kind, slug.data, new Date(clock()));
    if (deleted.result === "not-found") return apiErrorResponse(c, 404, "not-found");
    return c.json(adminCatalogDeleteResponseSchema.encode(deleted));
  };
  admin.delete("/catalog/products/:slug", remove("product"));
  admin.delete("/catalog/categories/:slug", remove("category"));

  admin.post("/catalog", async (c) => {
    const body = adminCatalogEditRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    const saved = await saveCatalogEdit(db, body.data.yaml, new Date(clock()));
    return c.json(adminCatalogSaveResponseSchema.encode(saved));
  });

  admin.post("/catalog/preview", async (c) => {
    const body = adminCatalogEditRequestSchema.safeParse(await readJson(c.req.raw));
    if (!body.success) return apiErrorResponse(c, 400, "invalid-request");
    return c.json(
      adminCatalogPreviewResponseSchema.encode(await previewCatalogFilters(db, body.data.yaml)),
    );
  });
}
