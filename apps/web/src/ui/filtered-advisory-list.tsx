import { ADVISORY_SORTS, type AdvisorySort } from "@sti/core";
import { type ReactNode, useRef } from "react";
import { useAdvisoryList, useCategories, useSources } from "../api/api-queries.ts";
import {
  type AdvisoryFilters,
  clearFilters,
  describeActiveFilters,
  SORT_LABELS,
} from "../filters/advisory-filters.ts";
import { AdvisoryList } from "./advisory-list.tsx";
import { Card } from "./card.tsx";
import { FilterChip } from "./filter-chip.tsx";
import { FilterPanel } from "./filter-panel.tsx";
import { FilterSheet } from "./filter-sheet.tsx";

/**
 * The one filter layout of every Advisory list: a left panel from 1024 px, a bottom sheet
 * below it, and the active filters as navy pills in the toolbar over the table.
 * `panelExtra` is a page's own control at the top of the panel.
 */
export function FilteredAdvisoryList({
  filters,
  onChange,
  params,
  empty,
  showCategory = true,
  showExploited = true,
  defaultSort = "published",
  panelExtra,
}: {
  filters: AdvisoryFilters;
  onChange: (next: AdvisoryFilters) => void;
  /** The `/api/advisories` query, including the page's own scope. */
  params: URLSearchParams;
  empty: string;
  showCategory?: boolean;
  /** False where every Advisory listed is exploited, such as the Exploited page. */
  showExploited?: boolean;
  /** The sort when the URL names none; choosing it leaves `sort` out of the URL. */
  defaultSort?: AdvisorySort;
  panelExtra?: ReactNode;
}) {
  const categories = useCategories();
  const sources = useSources();
  // The same query as the list's, so the counts cost no extra request.
  const latestCounts = useAdvisoryList(params).data?.pages[0]?.bySeverity;
  // While a new filter loads, keep the last counts rather than blank them.
  const lastCounts = useRef(latestCounts);
  if (latestCounts) lastCounts.current = latestCounts;
  const counts = latestCounts ?? lastCounts.current;
  const active = describeActiveFilters(filters, {
    category: (slug) => categories.data?.items.find((c) => c.slug === slug)?.name,
    source: (id) => sources.data?.items.find((s) => s.id === id)?.attribution?.name,
  }).filter(
    (f) => (showCategory || f.key !== "category") && (showExploited || f.key !== "exploited"),
  );

  // A removed pill or Reset button unmounts, so focus moves to the results first, in place.
  const results = useRef<HTMLElement>(null);
  const change = (next: AdvisoryFilters) => {
    results.current?.focus({ preventScroll: true });
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
      <aside aria-label="Filters" className="hidden w-72 shrink-0 lg:block">
        <Card>
          <FilterPanel
            filters={filters}
            onChange={onChange}
            counts={counts}
            showCategory={showCategory}
            showExploited={showExploited}
            extra={panelExtra}
            onReset={() => change(clearFilters(filters))}
          />
        </Card>
      </aside>
      <div className="flex flex-wrap items-center gap-2 lg:hidden">
        {panelExtra}
        <FilterSheet
          filters={filters}
          onApply={onChange}
          count={active.length}
          counts={counts}
          showCategory={showCategory}
          showExploited={showExploited}
        />
      </div>
      <section
        ref={results}
        tabIndex={-1}
        aria-label="Results"
        className="min-w-0 flex-1 space-y-3"
      >
        <AdvisoryList
          params={params}
          empty={empty}
          controls={
            <>
              {active.length > 0 && (
                <ul aria-label="Active filters" className="flex flex-wrap gap-2">
                  {active.map((f) => (
                    <li key={f.label}>
                      <FilterChip label={f.label} onRemove={() => change(f.without)} />
                    </li>
                  ))}
                </ul>
              )}
              <label className="ml-auto flex min-w-0 max-w-full items-center gap-2 text-dense">
                <span className="font-semibold text-text-secondary">Sort</span>
                <select
                  value={filters.sort ?? defaultSort}
                  onChange={(e) => {
                    const sort = e.currentTarget.value;
                    onChange({
                      ...filters,
                      sort: ADVISORY_SORTS.find((known) => known === sort && known !== defaultSort),
                    });
                  }}
                  className="min-h-control min-w-0 max-w-full rounded-control border border-border bg-surface px-2.5"
                >
                  {Object.entries(SORT_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                      {value === "exploited" ? " (exploited only)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </>
          }
        />
      </section>
    </div>
  );
}
