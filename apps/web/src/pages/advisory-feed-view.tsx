import { Link } from "@tanstack/react-router";
import { type FollowScope, scopeParams } from "../api/api-queries.ts";
import { type AdvisoryFilters, advisoryListParams } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { FilterSidebar } from "../ui/filter-sidebar.tsx";
import { StatTiles } from "../ui/stat-tiles.tsx";

const switchClass = "min-h-control rounded-control px-3 py-1";
const switchActive = { className: "bg-surface font-medium shadow-sm" };

/**
 * The Latest view: the stat tiles, the "Everything | Following" switch, the filter sidebar, the
 * Advisory list and, on wide screens, the newest Bulletins (ADR-0016). With
 * `following` it is limited to those Products and Vendors (the Following page).
 */
export function AdvisoryFeedView({
  filters,
  onFiltersChange,
  following,
}: {
  filters: AdvisoryFilters;
  onFiltersChange: (next: AdvisoryFilters) => void;
  following?: FollowScope;
}) {
  const params = advisoryListParams(filters, following ?? {});
  const bulletinParams = new URLSearchParams({ limit: "10" });
  for (const [key, value] of following ? scopeParams(following) : [])
    bulletinParams.set(key, value);
  return (
    <div className="space-y-4">
      <StatTiles scope={following} />
      <div className="flex flex-wrap items-center gap-3">
        <nav
          aria-label="Everything or Following"
          className="flex rounded-control border border-hairline bg-page p-0.5"
        >
          <Link
            to="/"
            search={filters}
            activeOptions={{ includeSearch: false }}
            className={switchClass}
            activeProps={switchActive}
          >
            Everything
          </Link>
          <Link
            to="/following"
            search={filters}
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
      <div className="flex flex-col gap-6 md:flex-row">
        <FilterSidebar filters={filters} onChange={onFiltersChange} />
        <div className="min-w-0 flex-1">
          <AdvisoryList
            params={params}
            empty="No Advisories match these filters. Try a wider date range or fewer filters."
          />
        </div>
        <aside aria-label="Newest Bulletins" className="hidden w-80 shrink-0 xl:block">
          <h2 className="mb-2 font-medium">Newest Bulletins</h2>
          <BulletinList params={bulletinParams} empty="No Bulletins yet." />
        </aside>
      </div>
    </div>
  );
}
