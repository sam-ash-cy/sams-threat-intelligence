import { Link } from "@tanstack/react-router";
import { scopeParams, useCategories } from "../api/api-queries.ts";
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
 */
export function LatestOverview() {
  const featured = topLevelCategories(useCategories().data?.items ?? []).filter((c) => c.featured);
  const followed = useFollowed();
  const following = followed.products.length > 0 || followed.vendors.length > 0;
  const params = following ? scopeParams(followed) : new URLSearchParams({ catalog: "true" });
  params.set("limit", FIX_FIRST_SHOWN);
  return (
    <>
      <div className="space-y-2">
        <AdvisorySearchForm />
        {/* A failed Categories request leaves the link; the header menu says why (ADR-0058). */}
        <div className="flex flex-wrap items-center gap-2">
          {featured.length > 0 && (
            <CategoryLinks label="Featured Categories" categories={featured} />
          )}
          <Link to="/categories" className="inline-flex min-h-target items-center text-accent">
            All Categories
          </Link>
        </div>
      </div>
      <PageSection title="Fix this first">
        <p className="text-text-secondary text-xs">
          {following ? "Across what you Follow." : "Across every Product in the Catalog."}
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
