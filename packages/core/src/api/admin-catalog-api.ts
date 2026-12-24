import { z } from "zod";

/**
 * The Admin's Catalog editor (ADR-0051) under `/api/admin/catalog`, behind the
 * session and CSRF token (ADR-0022). An entry is edited as catalog-file YAML,
 * the import format (ADR-0036), so saving runs the same validation as
 * `catalog:load`.
 */

/** Largest YAML the editor sends: one Product or Category, with room to spare. */
export const MAX_CATALOG_EDIT_BYTES = 64 * 1024;

/** `GET /api/admin/catalog/{products,categories}/:slug`: one entry as YAML. */
export const adminCatalogEntrySchema = z.strictObject({ yaml: z.string() });
export type AdminCatalogEntry = z.output<typeof adminCatalogEntrySchema>;

/** `POST /api/admin/catalog` and `POST /api/admin/catalog/preview`. */
export const adminCatalogEditRequestSchema = z.strictObject({
  yaml: z.string().min(1).max(MAX_CATALOG_EDIT_BYTES),
});
export type AdminCatalogEditRequest = z.output<typeof adminCatalogEditRequestSchema>;

/** The validator's problems, one line each, when the YAML is refused. */
const invalid = z.strictObject({ result: z.literal("invalid"), problems: z.array(z.string()) });

/** `POST /api/admin/catalog`: saved, with the slugs written, or refused. */
export const adminCatalogSaveResponseSchema = z.discriminatedUnion("result", [
  z.strictObject({
    result: z.literal("saved"),
    products: z.array(z.string()),
    categories: z.array(z.string()),
  }),
  invalid,
]);
export type AdminCatalogSaveResponse = z.output<typeof adminCatalogSaveResponseSchema>;

/**
 * `POST /api/admin/catalog/preview`: how many Advisories each filter in the
 * YAML would show (ADR-0041), without saving.
 */
export const adminCatalogPreviewResponseSchema = z.discriminatedUnion("result", [
  z.strictObject({
    result: z.literal("valid"),
    filters: z.array(z.strictObject({ slug: z.string(), advisoryCount: z.number().int() })),
  }),
  invalid,
]);
export type AdminCatalogPreviewResponse = z.output<typeof adminCatalogPreviewResponseSchema>;

/**
 * `DELETE /api/admin/catalog/{products,categories}/:slug`: deleted, or refused
 * (a Category that still has child Categories or Products).
 */
export const adminCatalogDeleteResponseSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("deleted") }),
  invalid,
]);
export type AdminCatalogDeleteResponse = z.output<typeof adminCatalogDeleteResponseSchema>;
