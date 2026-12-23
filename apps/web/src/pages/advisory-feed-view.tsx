import { Link } from "@tanstack/react-router";
import {
  type FollowScope,
  scopeParams,
  useAdvisoryList,
  useBulletinList,
  useStats,
} from "../api/api-queries.ts";
import { type AdvisoryFilters, advisoryListParams } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { FilterSidebar } from "../ui/filter-sidebar.tsx";
import { PartialNotice } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { StatTiles } from "../ui/stat-tiles.tsx";

const switchClass = "min-h-control rounded-control px-3 py-1";
const switchActive = { className: "bg-surface font-medium shadow-sm" };

/**
 * The Latest view: the stat tiles, the "Everything | Following" switch, the filter sidebar, the
 * Advisory list and the newest Bulletins (ADR-0016): beside the list on wide screens, a tab
 * below that (ADR-0058). With `following` it is limited to those Products and Vendors (the
 * Following page).
 */
export function AdvisoryFeedView({
  filters,
  tab = "advisories",
  onFiltersChange,
  following,
}: {
  filters: AdvisoryFilters;
  tab?: string | undefined;
  onFiltersChange: (next: AdvisoryFilters) => void;
  following?: FollowScope;
}) {
  const params = advisoryListParams(filters, following ?? {});
  const bulletinParams = new URLSearchParams({ limit: "10" });
  for (const [key, value] of following ? scopeParams(following) : [])
    bulletinParams.set(key, value);
  // The same query keys as the sections below, so nothing is asked twice.
  const stats = useStats(following);
  const advisories = useAdvisoryList(params);
  const bulletins = useBulletinList(bulletinParams);
  const parts = [
    { name: "the weekly counts", query: stats },
    { name: "Advisories", query: advisories },
    { name: "Bulletins", query: bulletins },
  ].map(({ name, query }) => ({
    name,
    failed: query.isError && query.data === undefined,
    loaded: query.data !== undefined,
    retry: query.refetch,
  }));
  return (
    <div className="space-y-4">
      <PartialNotice parts={parts} />
      <StatTiles scope={following} />
      <div className="flex flex-wrap items-center gap-3">
        <nav
          aria-label="Everything or Following"
          className="flex rounded-control border border-hairline bg-page p-0.5"
        >
          <Link
            to="/"
            search={{ ...filters, tab }}
            activeOptions={{ includeSearch: false }}
            className={switchClass}
            activeProps={switchActive}
          >
            Everything
          </Link>
          <Link
            to="/following"
            search={{ ...filters, tab }}
            activeOptions={{ includeSearch: false }}
            className={switchClass}
            activeProps={switchActive}
          >
            Following
          </Link>
        </nav>
        {filters.q && (
          <p>
            Advisories matching “{filters.q}”{" "}
            <button
              type="button"
              className="min-h-target text-accent"
              onClick={() => onFiltersChange({ ...filters, q: undefined })}
            >
              Clear search
            </button>
          </p>
        )}
      </div>
      <div className="xl:hidden">
        <PageTabs
          tabs={[
            { id: "advisories", label: "Advisories" },
            { id: "bulletins", label: "Bulletins" },
          ]}
          current={tab === "bulletins" ? "bulletins" : "advisories"}
        />
      </div>
      {/* Both columns are always rendered: below `xl` the tab picks one, from `xl` both show. */}
      <div className="flex gap-6">
        <div
          className={`min-w-0 flex-1 flex-col gap-6 md:flex-row ${tab === "bulletins" ? "hidden xl:flex" : "flex"}`}
        >
          <FilterSidebar filters={filters} onChange={onFiltersChange} />
          <div className="min-w-0 flex-1">
            <AdvisoryList
              params={params}
              empty="No Advisories match these filters. Try a wider date range or fewer filters."
            />
          </div>
        </div>
        <aside
          aria-label="Newest Bulletins"
          className={`min-w-0 flex-1 xl:block xl:w-80 xl:flex-none ${tab === "bulletins" ? "block" : "hidden"}`}
        >
          <h2 className="mb-2 font-medium">Newest Bulletins</h2>
          <BulletinList params={bulletinParams} empty="No Bulletins yet." />
        </aside>
      </div>
    </div>
  );
}
