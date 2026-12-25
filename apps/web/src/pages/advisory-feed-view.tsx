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
import { StatTiles } from "../ui/stat-tiles.tsx";

const switchClass =
  "flex min-h-8 flex-1 items-center justify-center rounded-[7px] px-3 font-semibold text-dense text-text-secondary hover:text-text";
const switchActive = { className: "bg-surface text-text shadow-raised" };

/**
 * The Latest view: the stat tiles (Following only), the filtered Advisory list with
 * "Everything | Following" at the top of its filter panel, then the newest Bulletins as news.
 * With `following` it is limited to those Products and Vendors (the Following page).
 */
export function AdvisoryFeedView({
  filters,
  onFiltersChange,
  following,
  after,
  showStats = true,
}: {
  filters: AdvisoryFilters;
  onFiltersChange: (next: AdvisoryFilters) => void;
  following?: FollowScope;
  /** Sections under the list and news: the home page's Fix this first and ways in. */
  after?: ReactNode;
  /** The four stat tiles; the home page shows its numbers in its hero instead. */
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
    <div className="space-y-6">
      <PartialNotice parts={parts} />
      {showStats && <StatTiles scope={following} />}
      {filters.q && (
        <p>
          Advisories matching “{filters.q}”{" "}
          <button
            type="button"
            className="min-h-target font-semibold text-accent"
            onClick={() => onFiltersChange({ ...filters, q: undefined })}
          >
            Clear search
          </button>
        </p>
      )}
      <FilteredAdvisoryList
        filters={filters}
        onChange={onFiltersChange}
        params={params}
        empty="No Advisories match these filters. Try a wider date range or fewer filters."
        panelExtra={
          <nav
            aria-label="Everything or Following"
            className="flex min-w-56 rounded-control bg-page p-1"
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
        }
      />
      <section aria-label="Latest news" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold text-[20px]">Latest news</h2>
          <Link
            to="/news"
            className="inline-flex min-h-target items-center font-semibold text-accent"
          >
            All news
          </Link>
        </div>
        <BulletinList params={bulletinParams} empty="No news yet." />
      </section>
      {after}
    </div>
  );
}
