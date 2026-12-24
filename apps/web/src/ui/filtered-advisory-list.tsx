import { useRef } from "react";
import { useCategories, useSources } from "../api/api-queries.ts";
import {
  type AdvisoryFilters,
  clearFilters,
  describeActiveFilters,
  SORT_LABELS,
} from "../filters/advisory-filters.ts";
import { AdvisoryList } from "./advisory-list.tsx";
import { Button } from "./button.tsx";
import { FilterChip } from "./filter-chip.tsx";
import { FilterSheet } from "./filter-sheet.tsx";
import { FilterSidebar } from "./filter-sidebar.tsx";

/**
 * The one filter layout of every Advisory list (ADR-0057): a sidebar from 768 px,
 * a bottom sheet below it, and the active filters as chips above the list.
 */
export function FilteredAdvisoryList({
  filters,
  onChange,
  params,
  empty,
  showCategory = true,
}: {
  filters: AdvisoryFilters;
  onChange: (next: AdvisoryFilters) => void;
  /** The `/api/advisories` query, including the page's own scope. */
  params: URLSearchParams;
  empty: string;
  showCategory?: boolean;
}) {
  const categories = useCategories();
  const sources = useSources();
  const active = describeActiveFilters(filters, {
    category: (slug) => categories.data?.items.find((c) => c.slug === slug)?.name,
    source: (id) => sources.data?.items.find((s) => s.id === id)?.attribution?.name,
  }).filter((f) => showCategory || f.key !== "category");

  // A removed chip or Reset button unmounts, so focus moves to the results first.
  const results = useRef<HTMLElement>(null);
  const change = (next: AdvisoryFilters) => {
    results.current?.focus();
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3 md:flex-row md:gap-6">
      <aside aria-label="Filters" className="hidden w-60 shrink-0 md:block">
        <FilterSidebar filters={filters} onChange={onChange} showCategory={showCategory} />
      </aside>
      <div className="md:hidden">
        <FilterSheet
          filters={filters}
          onApply={onChange}
          count={active.length}
          showCategory={showCategory}
        />
      </div>
      <section
        ref={results}
        tabIndex={-1}
        aria-label="Results"
        className="min-w-0 flex-1 space-y-2"
      >
        {active.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <ul aria-label="Active filters" className="flex flex-wrap gap-2">
              {active.map((f) => (
                <li key={f.label}>
                  <FilterChip label={f.label} onRemove={() => change(f.without)} />
                </li>
              ))}
            </ul>
            <Button variant="quiet" onClick={() => change(clearFilters(filters))}>
              Reset filters
            </Button>
          </div>
        )}
        <label className="flex flex-wrap items-center gap-2 text-dense">
          <span className="text-text-secondary">Sort</span>
          <select
            value={filters.sort ?? "published"}
            onChange={(e) =>
              onChange({
                ...filters,
                sort: e.currentTarget.value === "exploited" ? "exploited" : undefined,
              })
            }
            className="min-h-target rounded-control border border-border bg-surface px-2"
          >
            {Object.entries(SORT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
                {value === "exploited" ? " (exploited only)" : ""}
              </option>
            ))}
          </select>
        </label>
        <AdvisoryList params={params} empty={empty} />
      </section>
    </div>
  );
}
