import { getRouteApi } from "@tanstack/react-router";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";

const route = getRouteApi("/");

/** `/`: what's new across the whole Catalog (ADR-0016). */
export function LatestPage() {
  const { tab, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <>
      <h1 className="sr-only">Latest Advisories</h1>
      <AdvisoryFeedView
        filters={filters}
        tab={tab}
        onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
      />
    </>
  );
}
