import { FIX_FIRST_MAX_LIMIT, FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  MAX_PRODUCTS_PER_REQUEST,
  scopeParams,
  useCategory,
  useProduct,
  useVendor,
} from "../api/api-queries.ts";
import { useFollowed } from "../following/following-store.ts";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const route = getRouteApi("/fix-first");

const tabLink =
  "inline-flex min-h-target items-center text-accent hover:underline aria-[current=page]:font-medium aria-[current=page]:text-text";

/**
 * `/fix-first`: the whole Fix this first list (ADR-0047), for one Product,
 * Vendor or Category from the URL, else for what the visitor follows or every
 * tracked Product, with the ranking rule in words above it.
 */
export function FixFirstPage() {
  usePageTitle(FIXED_PAGE_TITLES["/fix-first"]);
  const search = route.useSearch();
  const followed = useFollowed();
  const products = followed.products.slice(0, MAX_PRODUCTS_PER_REQUEST);
  const following = products.length > 0 || followed.vendors.length > 0;
  const named = search.product ?? search.vendor ?? search.category;
  const scope = search.scope ?? (following ? "following" : "everything");

  const params = named
    ? new URLSearchParams(
        search.product
          ? { product: search.product }
          : search.vendor
            ? { vendor: search.vendor }
            : { category: named },
      )
    : scope === "following" && following
      ? scopeParams({ products, vendors: followed.vendors })
      : new URLSearchParams({ catalog: "true" });
  params.set("limit", String(FIX_FIRST_MAX_LIMIT));

  return (
    <div className="space-y-4">
      <PageHeader title="Fix this first">
        <p className="text-text-secondary">
          {search.product ? (
            <ProductScope slug={search.product} />
          ) : search.vendor ? (
            <VendorScope slug={search.vendor} />
          ) : search.category ? (
            <CategoryScope slug={search.category} />
          ) : scope === "following" && following ? (
            "For the products and vendors you follow."
          ) : (
            "For every tracked product."
          )}
        </p>
      </PageHeader>
      {named ? (
        <Link to="/fix-first" search={{ scope: "everything" }} className={scopeLink}>
          Show every tracked product instead
        </Link>
      ) : (
        following && (
          <nav aria-label="Whose list" className="flex flex-wrap gap-x-4">
            <Link
              to="/fix-first"
              search={{ scope: "following" }}
              activeOptions={{ exact: true, includeSearch: true }}
              aria-current={scope === "following" ? "page" : undefined}
              className={tabLink}
            >
              What you follow
            </Link>
            <Link
              to="/fix-first"
              search={{ scope: "everything" }}
              activeOptions={{ exact: true, includeSearch: true }}
              aria-current={scope === "everything" ? "page" : undefined}
              className={tabLink}
            >
              Every tracked product
            </Link>
          </nav>
        )
      )}
      <FixFirstList
        params={params}
        ruleOpen
        empty={
          named
            ? "No advisory affects it yet."
            : scope === "following" && following
              ? "No advisory affects what you follow yet."
              : "No advisory affects a tracked product yet."
        }
      />
      <p className="text-dense text-text-secondary">
        Shows the top {FIX_FIRST_MAX_LIMIT} of each list.
      </p>
    </div>
  );
}

const scopeLink = "text-accent underline underline-offset-2";

function ProductScope({ slug }: { slug: string }) {
  const name = useProduct(slug).data?.name ?? slug;
  return (
    <>
      For{" "}
      <Link to="/products/$slug" params={{ slug }} className={scopeLink}>
        {name}
      </Link>
      .
    </>
  );
}

function VendorScope({ slug }: { slug: string }) {
  const name = useVendor(slug).data?.name ?? slug;
  return (
    <>
      For every product by{" "}
      <Link to="/vendors/$slug" params={{ slug }} className={scopeLink}>
        {name}
      </Link>
      .
    </>
  );
}

function CategoryScope({ slug }: { slug: string }) {
  const name = useCategory(slug).data?.name ?? slug;
  return (
    <>
      For the products in{" "}
      <Link to="/categories/$slug" params={{ slug }} className={scopeLink}>
        {name}
      </Link>
      .
    </>
  );
}
