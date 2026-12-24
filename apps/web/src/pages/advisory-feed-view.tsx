import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  type FollowScope,
  scopeParams,
  useAdvisoryList,
  useBulletinList,
  useStats,
} from "../api/api-queries.ts";
import { type AdvisoryFilters, advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { PartialNotice } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { StatTiles } from "../ui/stat-tiles.tsx";

const switchClass = "min-h-control rounded-control px-3 py-1";
const switchActive = { className: "bg-surface font-medium text-text ring-1 ring-border" };

/**
 * The Latest view: the stat tiles (Following only since ADR-0068), the "Everything |
 * Following" switch, the filtered Advisory list and the newest Bulletins as news (ADR-0016): beside the list on wide screens, a tab
 * below that (ADR-0058). With `following` it is limited to those Products and Vendors (the
 * Following page).
 */
export function AdvisoryFeedView({
  filters,
  tab = "advisories",
  onFiltersChange,
  following,
  overview,
  after,
  showStats = true,
}: {
  filters: AdvisoryFilters;
  tab?: string | undefined;
  onFiltersChange: (next: AdvisoryFilters) => void;
  following?: FollowScope;
  /** Sections above the list: the home page's line and search box (ADR-0068). */
  overview?: ReactNode;
  /** Sections under the list: the home page's Fix this first and ways in (ADR-0068). */
  after?: ReactNode;
  /** The four stat tiles; the home page says its numbers in a sentence instead (ADR-0068). */
  showStats?: boolean;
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
    ...(showStats ? [{ name: "the weekly counts", query: stats }] : []),
    { name: "Advisories", query: advisories },
    { name: "News", query: bulletins },
  ].map(({ name, query }) => ({
    name,
    failed: query.isError && query.data === undefined,
    loaded: query.data !== undefined,
    retry: query.refetch,
  }));
  return (
    <div className="space-y-4">
      <PartialNotice parts={parts} />
      {showStats && <StatTiles scope={following} />}
      {overview}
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
            { id: "bulletins", label: "News" },
          ]}
          current={tab === "bulletins" ? "bulletins" : "advisories"}
        />
      </div>
      {/* Both columns are always rendered: below `xl` the tab picks one, from `xl` both show. */}
      <div className="flex gap-6">
        <div className={`min-w-0 flex-1 ${tab === "bulletins" ? "hidden xl:block" : "block"}`}>
          <FilteredAdvisoryList
            filters={filters}
            onChange={onFiltersChange}
            params={params}
            empty="No Advisories match these filters. Try a wider date range or fewer filters."
          />
        </div>
        <aside
          aria-label="Latest news"
          className={`min-w-0 flex-1 xl:block xl:w-80 xl:flex-none ${tab === "bulletins" ? "block" : "hidden"}`}
        >
          <h2 className="mb-2 font-medium">Latest news</h2>
          <BulletinList params={bulletinParams} empty="No news yet." />
          <Link to="/news" className="mt-2 inline-flex min-h-target items-center text-accent">
            All news
          </Link>
        </aside>
      </div>
      {after}
    </div>
  );
}
