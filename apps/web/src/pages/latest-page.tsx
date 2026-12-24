import { getRouteApi } from "@tanstack/react-router";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";
import { LatestOverview } from "./latest-overview.tsx";

const route = getRouteApi("/");

/** `/`: a short overview, then what's new across the whole Catalog (ADR-0016, ADR-0059). */
export function LatestPage() {
  const { tab, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <>
      <h1 className="sr-only">Latest Advisories</h1>
      <AdvisoryFeedView
        filters={filters}
        tab={tab}
        // A search shows its results straight away, without the overview above them.
        overview={filters.q ? undefined : <LatestOverview />}
        onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
      />
    </>
  );
}
