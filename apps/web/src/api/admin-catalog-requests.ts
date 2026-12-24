import {
  type AdminCatalogDeleteResponse,
  type AdminCatalogPreviewResponse,
  type AdminCatalogSaveResponse,
  adminCatalogDeleteResponseSchema,
  adminCatalogEntrySchema,
  adminCatalogPreviewResponseSchema,
  adminCatalogSaveResponseSchema,
} from "@sti/core";
import { sendAdminRequest } from "./admin-session-requests.ts";

/** The Catalog editor under `/api/admin/catalog` (ADR-0051): entries as catalog-file YAML. */

export async function readCatalogEntryYaml(
  kind: "products" | "categories",
  slug: string,
): Promise<string> {
  const response = await sendAdminRequest(`/api/admin/catalog/${kind}/${encodeURIComponent(slug)}`);
  return adminCatalogEntrySchema.parse(await response.json()).yaml;
}

export async function saveCatalogEdit(
  csrfToken: string,
  yaml: string,
): Promise<AdminCatalogSaveResponse> {
  const response = await sendAdminRequest("/api/admin/catalog", {
    method: "POST",
    csrfToken,
    body: { yaml },
  });
  return adminCatalogSaveResponseSchema.parse(await response.json());
}

export async function previewCatalogFilters(
  csrfToken: string,
  yaml: string,
): Promise<AdminCatalogPreviewResponse> {
  const response = await sendAdminRequest("/api/admin/catalog/preview", {
    method: "POST",
    csrfToken,
    body: { yaml },
  });
  return adminCatalogPreviewResponseSchema.parse(await response.json());
}

export async function deleteCatalogEntry(
  csrfToken: string,
  kind: "products" | "categories",
  slug: string,
): Promise<AdminCatalogDeleteResponse> {
  const response = await sendAdminRequest(
    `/api/admin/catalog/${kind}/${encodeURIComponent(slug)}`,
    { method: "DELETE", csrfToken },
  );
  return adminCatalogDeleteResponseSchema.parse(await response.json());
}
