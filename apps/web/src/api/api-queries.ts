import {
  advisoryListResponseSchema,
  advisoryPageResponseSchema,
  advisorySourceRecordsResponseSchema,
  bulletinListResponseSchema,
  categoryListResponseSchema,
  categoryPageResponseSchema,
  ecosystemListResponseSchema,
  ecosystemPackagesResponseSchema,
  fixFirstResponseSchema,
  newsPublishersResponseSchema,
  productFixesResponseSchema,
  productListResponseSchema,
  productPageResponseSchema,
  searchResponseSchema,
  sourceListResponseSchema,
  statsResponseSchema,
  threatProfileListResponseSchema,
  threatProfilePageResponseSchema,
  vendorListResponseSchema,
  vendorPageResponseSchema,
} from "@sti/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { PAGE_SIZE } from "../ui/pagination.tsx";
import { readApi } from "./read-api.ts";

/** One TanStack Query hook per API route the website reads. */

const seg = encodeURIComponent;

/** For data a visit does not need newer: going back to a page asks nothing for five minutes. */
const SLOW_CHANGING = 5 * 60_000;

export const useCategories = () =>
  useQuery({
    queryKey: ["categories"],
    queryFn: () => readApi("/api/categories", categoryListResponseSchema),
    staleTime: SLOW_CHANGING,
  });

/** The kinds of publisher that have posted news, for News's "Posted by" filter. */
export const useNewsPublishers = () =>
  useQuery({
    queryKey: ["news-publishers"],
    queryFn: () => readApi("/api/bulletins/publishers", newsPublishersResponseSchema),
    staleTime: SLOW_CHANGING,
  });

export const useCategory = (slug: string) =>
  useQuery({
    queryKey: ["category", slug],
    queryFn: () => readApi(`/api/categories/${seg(slug)}`, categoryPageResponseSchema),
  });

export const useProduct = (slug: string) =>
  useQuery({
    queryKey: ["product", slug],
    queryFn: () => readApi(`/api/products/${seg(slug)}`, productPageResponseSchema),
  });

/** Some Products' names by slug; a slug not in the Catalog is left out of the answer. */
export const useProductList = (slugs: readonly string[]) =>
  useQuery({
    queryKey: ["products", slugs.join(",")],
    queryFn: () =>
      readApi(
        "/api/products",
        productListResponseSchema,
        new URLSearchParams({ slug: slugs.join(",") }),
      ),
    enabled: slugs.length > 0,
    // Names already shown stay while a changed list is asked for again.
    placeholderData: keepPreviousData,
  });

/** The Advisories of these Products, counted, by slug: the first 200, as one request allows. */
export function useAdvisoriesOfProducts(products: readonly { slug: string }[]) {
  const slugs = products.slice(0, MAX_PRODUCTS_PER_REQUEST).map((p) => p.slug);
  const items = useProductList(slugs).data?.items ?? [];
  return new Map(items.map((p) => [p.slug, p.advisories]));
}

/** Every Product in the Catalog by name, with its Vendor: the A to Z page. */
export const useAllProducts = () =>
  useQuery({
    // Its own key: a followed Product with slug "all" must not share the cache.
    queryKey: ["product-directory"],
    queryFn: () => readApi("/api/products", productListResponseSchema),
    staleTime: SLOW_CHANGING,
  });

/** Every Vendor by name: the A to Z page. */
export const useAllVendors = () =>
  useQuery({
    queryKey: ["vendor-directory"],
    queryFn: () => readApi("/api/vendors", vendorListResponseSchema),
    staleTime: SLOW_CHANGING,
  });

export const useVendor = (slug: string) =>
  useQuery({
    queryKey: ["vendor", slug],
    queryFn: () => readApi(`/api/vendors/${seg(slug)}`, vendorPageResponseSchema),
  });

/** Some Vendors by slug, with their names and Products' slugs; unknown slugs are left out. */
export const useVendorList = (slugs: readonly string[]) =>
  useQuery({
    queryKey: ["vendors", slugs.join(",")],
    queryFn: () =>
      readApi(
        "/api/vendors",
        vendorListResponseSchema,
        new URLSearchParams({ slug: slugs.join(",") }),
      ),
    enabled: slugs.length > 0,
    // Names already shown stay while a changed list is asked for again.
    placeholderData: keepPreviousData,
  });

/** Every threat profile: the list page filters by kind and Source itself, so it can count them. */
export const useThreatProfileList = () =>
  useQuery({
    queryKey: ["threat-profiles", "all"],
    queryFn: () => readApi("/api/threat-profiles", threatProfileListResponseSchema),
    staleTime: SLOW_CHANGING,
  });

export const useThreatProfile = (sourceId: string, externalId: string) =>
  useQuery({
    queryKey: ["threat-profile", sourceId, externalId],
    queryFn: () =>
      readApi(
        `/api/threat-profiles/${seg(sourceId)}/${seg(externalId)}`,
        threatProfilePageResponseSchema,
      ),
    staleTime: SLOW_CHANGING,
  });

export const useAdvisory = (id: string) =>
  useQuery({
    queryKey: ["advisory", id],
    queryFn: () => readApi(`/api/advisories/${seg(id)}`, advisoryPageResponseSchema),
  });

export const useAdvisorySourceRecords = (id: string) =>
  useQuery({
    queryKey: ["advisory-source-records", id],
    queryFn: () =>
      readApi(`/api/advisories/${seg(id)}/source-records`, advisorySourceRecordsResponseSchema),
  });

export const useEcosystems = () =>
  useQuery({
    queryKey: ["ecosystems"],
    queryFn: () => readApi("/api/ecosystems", ecosystemListResponseSchema),
    staleTime: SLOW_CHANGING,
  });

/** The packages one ecosystem's Advisories name, newest Advisory first. */
export const useEcosystemPackages = (name: string) =>
  useQuery({
    queryKey: ["ecosystem-packages", name],
    queryFn: () =>
      readApi(
        `/api/ecosystems/${encodeURIComponent(name)}/packages`,
        ecosystemPackagesResponseSchema,
      ),
    staleTime: SLOW_CHANGING,
  });

export const useSources = () =>
  useQuery({
    queryKey: ["sources"],
    queryFn: () => readApi("/api/sources", sourceListResponseSchema),
  });

/** Some Products and Vendors: a Visitor's Follows. */
export interface FollowScope {
  readonly products: readonly string[];
  readonly vendors: readonly string[];
}

/** The API names at most 200 Products in one request. */
export const MAX_PRODUCTS_PER_REQUEST = 200;

/** The `product` and `vendor` query of a scope, leaving out an empty list. */
export function scopeParams(scope: FollowScope): URLSearchParams {
  const params = new URLSearchParams();
  if (scope.products.length > 0) params.set("product", scope.products.join(","));
  if (scope.vendors.length > 0) params.set("vendor", scope.vendors.join(","));
  return params;
}

/** The stat tiles' weekly counts, for the whole Catalog or some Products and Vendors. */
export const useStats = (scope?: FollowScope) => {
  const params = scope ? scopeParams(scope) : undefined;
  return useQuery({
    queryKey: ["stats", params?.toString() ?? ""],
    queryFn: () => readApi("/api/stats", statsResponseSchema, params),
    staleTime: SLOW_CHANGING,
  });
};

/** "Fix this first" for a Category, some Products or some Vendors. */
export const useFixFirst = (params: URLSearchParams) =>
  useQuery({
    queryKey: ["fix-first", params.toString()],
    queryFn: () => readApi("/api/fix-first", fixFirstResponseSchema, params),
    staleTime: SLOW_CHANGING,
  });

export const useSearch = (q: string) =>
  useQuery({
    queryKey: ["search", q],
    queryFn: () => readApi("/api/search", searchResponseSchema, new URLSearchParams({ q })),
    enabled: q.trim() !== "",
  });

/**
 * One page of a list that pages by number: page `page` of `limit` items (25 unless the
 * params ask otherwise). Page 1 asks no `offset`, so it shares its cache with count queries.
 */
function usePagedList<T extends z.ZodType<{ total: number }>>(
  path: string,
  schema: T,
  params: URLSearchParams,
  page: number,
) {
  const pageParams = new URLSearchParams(params);
  const limit = Number(params.get("limit") ?? PAGE_SIZE);
  if (page > 1) pageParams.set("offset", String((page - 1) * limit));
  return useQuery({
    queryKey: [path, pageParams.toString()],
    queryFn: () => readApi(path, schema, pageParams),
    // The page shown stays while the next one loads, so the list does not jump.
    placeholderData: keepPreviousData,
  });
}

export const useAdvisoryList = (params: URLSearchParams, page = 1) =>
  usePagedList("/api/advisories", advisoryListResponseSchema, params, page);

export const useBulletinList = (params: URLSearchParams, page = 1) =>
  usePagedList("/api/bulletins", bulletinListResponseSchema, params, page);

/** A Product's Advisories with what each Source states fixes them. */
export const useProductFixes = (slug: string, page = 1) =>
  usePagedList(
    `/api/products/${seg(slug)}/fixes`,
    productFixesResponseSchema,
    new URLSearchParams(),
    page,
  );
