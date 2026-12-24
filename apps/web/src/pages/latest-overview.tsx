import { Link } from "@tanstack/react-router";
import { MAX_PRODUCTS_PER_REQUEST, scopeParams, useCategories } from "../api/api-queries.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";
import { useFollowed } from "../following/following-store.ts";
import { AdvisorySearchForm } from "../ui/advisory-search-form.tsx";
import { CategoryLinks } from "../ui/category-links.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { PageSection } from "../ui/page-section.tsx";

/** How many Advisories of each Fix this first list the overview shows. */
const FIX_FIRST_SHOWN = "5";

/**
 * Latest's ways in and what to fix first (ADR-0059): search, the featured
 * sections, then Fix this first for the Following list, or else the Catalog.
 * While searching only the box stays, so it keeps the focus and the results
 * are not buried.
 */
export function LatestOverview({ searching }: { searching: boolean }) {
  return (
    <div className="space-y-4">
      <AdvisorySearchForm />
      {!searching && <WaysInAndFixFirst />}
    </div>
  );
}

function WaysInAndFixFirst() {
  const featured = topLevelCategories(useCategories().data?.items ?? []).filter((c) => c.featured);
  const followed = useFollowed();
  const { vendors } = followed;
  const products = followed.products.slice(0, MAX_PRODUCTS_PER_REQUEST);
  const following = products.length > 0 || vendors.length > 0;
  const params = following
    ? scopeParams({ products, vendors })
    : new URLSearchParams({ catalog: "true" });
  params.set("limit", FIX_FIRST_SHOWN);
  return (
    <>
      {/* A failed Categories request leaves the link; the header menu says why (ADR-0058). */}
      <div className="flex flex-wrap items-center gap-2">
        {featured.length > 0 && <CategoryLinks label="Featured Categories" categories={featured} />}
        <Link to="/categories" className="inline-flex min-h-target items-center text-accent">
          All Categories
        </Link>
      </div>
      <PageSection title="Fix this first">
        <p className="text-text-secondary text-xs">
          {!following && "Across every Product in the Catalog."}
          {following &&
            (followed.products.length > products.length
              ? `Across your Vendors and the first ${MAX_PRODUCTS_PER_REQUEST} Products you Follow.`
              : "Across what you Follow.")}
        </p>
        <FixFirstList
          params={params}
          empty={
            following
              ? "No Advisories affect what you Follow yet."
              : "No Advisories affect a Product in the Catalog yet."
          }
        />
      </PageSection>
    </>
  );
}
