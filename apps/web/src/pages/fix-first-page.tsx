import {
  FIX_FIRST_MAX_LIMIT,
  FIXED_PAGE_TITLES,
  fixFirstResponseSchema,
  fixFirstToCsv,
} from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  scopeParams,
  useCategory,
  useFixFirst,
  useProduct,
  useVendor,
} from "../api/api-queries.ts";
import { readApi } from "../api/read-api.ts";
import { fixFirstParams } from "../filters/advisory-filters.ts";
import { followsAnything, useFollowed } from "../following/following-store.ts";
import { Button, buttonClass } from "../ui/button.tsx";
import { CopyButton } from "../ui/copy-button.tsx";
import { countText } from "../ui/count-text.ts";
import { FilteredFixFirstList } from "../ui/filtered-advisory-list.tsx";
import { fixFirstPageParams } from "../ui/fix-first-list.tsx";
import { DownloadIcon, HeroArt, StarIcon } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { usePageNumber } from "../ui/pagination.tsx";
import type { RouteLink } from "../ui/route-link.ts";
import { saveCsv } from "../ui/save-csv.ts";

const route = getRouteApi("/fix-first");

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
  const following = followsAnything(followed);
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
      ? scopeParams(followed)
      : new URLSearchParams({ catalog: "true" });
  const params = fixFirstParams(scopeOnly, filters);

  // The same query as the list's, so the tiles cost no extra request.
  const list = useFixFirst(
    fixFirstPageParams(params, usePageNumber("page"), usePageNumber("possiblePage")),
  ).data;
  const stats: HeroStat[] = [
    {
      label: "Exploited",
      value: countText(list?.tierCounts[0]),
      detail: "fix these today",
      tone: "red",
    },
    { label: "Exploitation reported", value: countText(list?.tierCounts[1]), tone: "amber" },
    { label: "Ranked", value: countText(list?.total), detail: "sure matches" },
  ];
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    await saveCsv("fix-this-first.csv", async () => {
      const top = new URLSearchParams(params);
      top.set("limit", String(FIX_FIRST_MAX_LIMIT));
      return fixFirstToCsv((await readApi("/api/fix-first", fixFirstResponseSchema, top)).items);
    });
    setExporting(false);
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
          <Link to="/fix-first" search={{ scope: "everything" }} className={linkClass()}>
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
                className={linkClass("choice")}
              >
                What you follow
              </Link>
              <Link
                to="/fix-first"
                search={{ ...filters, scope: "everything" }}
                activeOptions={{ exact: true, includeSearch: true }}
                aria-current={scope === "everything" ? "page" : undefined}
                className={linkClass("choice")}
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

/** "For the products in CMS.", with a link to the page of the one thing the list is for. */
function ScopeLine({ words, name, link }: { words: string; name: string; link: RouteLink }) {
  return (
    <>
      {words}{" "}
      <Link {...link} className={linkClass("on-navy-strong")}>
        {name}
      </Link>
      .
    </>
  );
}

const ProductScope = ({ slug }: { slug: string }) => (
  <ScopeLine
    words="For"
    name={useProduct(slug).data?.name ?? slug}
    link={{ to: "/products/$slug", params: { slug } }}
  />
);

const VendorScope = ({ slug }: { slug: string }) => (
  <ScopeLine
    words="For every product by"
    name={useVendor(slug).data?.name ?? slug}
    link={{ to: "/vendors/$slug", params: { slug } }}
  />
);

const CategoryScope = ({ slug }: { slug: string }) => (
  <ScopeLine
    words="For the products in"
    name={useCategory(slug).data?.name ?? slug}
    link={{ to: "/categories/$slug", params: { slug } }}
  />
);
