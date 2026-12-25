import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { usePageTitle } from "../ui/page-title.ts";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";
import { BrowseByCategory, HomeHero, HomeMore } from "./latest-overview.tsx";

const route = getRouteApi("/");

/**
 * `/`: the navy hero (what the site is, this week, the key actions and the search box), then
 * Browse by category, the filter panel and the Advisory table, the latest news, then Fix this
 * first and today's official news.
 */
export function LatestPage() {
  usePageTitle(FIXED_PAGE_TITLES["/"]);
  const { tab, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const searching = filters.q !== undefined;
  return (
    <>
      <HomeHero searching={searching} />
      <AdvisoryFeedView
        filters={filters}
        before={<BrowseByCategory searching={searching} />}
        after={<HomeMore searching={searching} />}
        onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
      />
    </>
  );
}
