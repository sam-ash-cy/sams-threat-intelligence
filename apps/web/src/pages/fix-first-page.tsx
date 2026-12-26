import {
  FIX_FIRST_MAX_LIMIT,
  FIXED_PAGE_TITLES,
  fixFirstResponseSchema,
  fixFirstToCsv,
} from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  MAX_PRODUCTS_PER_REQUEST,
  scopeParams,
  useCategory,
  useFixFirst,
  useProduct,
  useVendor,
} from "../api/api-queries.ts";
import { readApi } from "../api/read-api.ts";
import { fixFirstParams } from "../filters/advisory-filters.ts";
import { useFollowed } from "../following/following-store.ts";
import { Button, buttonClass } from "../ui/button.tsx";
import { CopyButton } from "../ui/copy-button.tsx";
import { downloadText } from "../ui/download-text.ts";
import { FilteredFixFirstList } from "../ui/filtered-advisory-list.tsx";
import { fixFirstPageParams } from "../ui/fix-first-list.tsx";
import { DownloadIcon, HeroArt, StarIcon } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { usePageNumber } from "../ui/pagination.tsx";
import { showToast } from "../ui/toast.tsx";

const route = getRouteApi("/fix-first");

const tabLink =
  "inline-flex min-h-target items-center text-accent hover:underline aria-[current=page]:font-medium aria-[current=page]:text-text";

/**
 * `/fix-first`: the whole Fix this first list, for one Product,
 * Vendor or Category from the URL, else for what the visitor follows or every
 * tracked Product, with the ranking rule in words above it.
 */
export function FixFirstPage() {
  usePageTitle(FIXED_PAGE_TITLES["/fix-first"]);
  const { severity, exploited, published, ...search } = route.useSearch();
  const filters = { severity, exploited, published };
  const navigate = route.useNavigate();
  const followed = useFollowed();
  const products = followed.products.slice(0, MAX_PRODUCTS_PER_REQUEST);
  const following = products.length > 0 || followed.vendors.length > 0;
  const named = search.product ?? search.vendor ?? search.category;
  const scope = search.scope ?? (following ? "following" : "everything");

  const scopeOnly = named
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
  const params = fixFirstParams(scopeOnly, filters);

  // The same query as the list's, so the tiles cost no extra request.
  const list = useFixFirst(
    fixFirstPageParams(params, usePageNumber("page"), usePageNumber("possiblePage")),
  ).data;
  const count = (n: number | undefined) => n?.toLocaleString("en") ?? "–";
  const stats: HeroStat[] = [
    {
      label: "Exploited",
      value: count(list?.tierCounts[0]),
      detail: "fix these today",
      tone: "red",
    },
    { label: "Exploitation reported", value: count(list?.tierCounts[1]), tone: "amber" },
    { label: "Ranked", value: count(list?.total), detail: "sure matches" },
  ];
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const top = new URLSearchParams(params);
      top.set("limit", String(FIX_FIRST_MAX_LIMIT));
      const all = await readApi("/api/fix-first", fixFirstResponseSchema, top);
      downloadText("fix-this-first.csv", fixFirstToCsv(all.items));
      showToast("Downloaded fix-this-first.csv.");
    } catch {
      showToast("Could not make the CSV. Try again.", "error");
    } finally {
      setExporting(false);
    }
  };
  // What you follow lives in this browser only, so a link to it would show the reader's own.
  const shareable = named !== undefined || !(scope === "following" && following);

  return (
    <>
      <PageHero
        eyebrow="Fix this first"
        title="Fix this first"
        description={
          <>
            <p>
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
            <p>Exploited first, then the rest by how likely and how bad. Work from the top.</p>
          </>
        }
        actions={
          <>
            <Link to="/following" className={buttonClass("primary", "large")}>
              <StarIcon />
              Manage what I follow
            </Link>
            <Button
              variant="on-dark"
              size="large"
              disabled={!list || list.total === 0}
              loading={exporting}
              title={`Saves the top ${FIX_FIRST_MAX_LIMIT} ranked advisories as a CSV file`}
              onClick={exportCsv}
            >
              <DownloadIcon />
              Export CSV
            </Button>
            {shareable && (
              <CopyButton text={window.location.href} variant="on-dark" size="large">
                Copy share link
              </CopyButton>
            )}
          </>
        }
        stats={stats}
        art={<HeroArt glyph="target" />}
      />
      <div className="space-y-4">
        {named ? (
          <Link to="/fix-first" search={{ scope: "everything" }} className={scopeLink}>
            Show every tracked product instead
          </Link>
        ) : (
          following && (
            <nav aria-label="Whose list" className="flex flex-wrap gap-x-4">
              <Link
                to="/fix-first"
                search={{ ...filters, scope: "following" }}
                activeOptions={{ exact: true, includeSearch: true }}
                aria-current={scope === "following" ? "page" : undefined}
                className={tabLink}
              >
                What you follow
              </Link>
              <Link
                to="/fix-first"
                search={{ ...filters, scope: "everything" }}
                activeOptions={{ exact: true, includeSearch: true }}
                aria-current={scope === "everything" ? "page" : undefined}
                className={tabLink}
              >
                Every tracked product
              </Link>
            </nav>
          )
        )}
        <FilteredFixFirstList
          filters={filters}
          onChange={(next) => navigate({ search: { ...search, ...next } })}
          scope={scopeOnly}
          ruleOpen
          empty={
            named
              ? "No advisory affects it yet."
              : scope === "following" && following
                ? "No advisory affects what you follow yet."
                : "No advisory affects a tracked product yet."
          }
        />
      </div>
    </>
  );
}

const scopeLink = "text-accent underline underline-offset-2";
const heroLink = "font-semibold text-on-navy underline underline-offset-2";

function ProductScope({ slug }: { slug: string }) {
  const name = useProduct(slug).data?.name ?? slug;
  return (
    <>
      For{" "}
      <Link to="/products/$slug" params={{ slug }} className={heroLink}>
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
      <Link to="/vendors/$slug" params={{ slug }} className={heroLink}>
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
      <Link to="/categories/$slug" params={{ slug }} className={heroLink}>
        {name}
      </Link>
      .
    </>
  );
}
