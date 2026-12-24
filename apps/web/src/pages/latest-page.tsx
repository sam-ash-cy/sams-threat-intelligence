import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { usePageTitle } from "../ui/page-title.ts";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";
import { HomeIntro, HomeMore } from "./latest-overview.tsx";

const route = getRouteApi("/");

/**
 * `/`: one line on what the site is, the search box, then the Advisory list in
 * the first screen; Fix this first and the ways in sit under it (ADR-0068,
 * superseding the order of ADR-0059).
 */
export function LatestPage() {
  usePageTitle(FIXED_PAGE_TITLES["/"]);
  const { tab, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <AdvisoryFeedView
      filters={filters}
      tab={tab}
      showStats={false}
      overview={<HomeIntro searching={filters.q !== undefined} />}
      after={<HomeMore searching={filters.q !== undefined} />}
      onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
    />
  );
}
