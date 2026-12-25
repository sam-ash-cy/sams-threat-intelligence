import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { usePageTitle } from "../ui/page-title.ts";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";
import { HomeHero, HomeMore } from "./latest-overview.tsx";

const route = getRouteApi("/");

/**
 * `/`: the navy hero (what the site is, this week, the key actions and the search box), then
 * the filter panel and the Advisory table, the latest news, Fix this first and the ways in.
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
        showStats={false}
        after={<HomeMore searching={searching} />}
        onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
      />
    </>
  );
}
