import { SEVERITIES } from "@sti/core";
import { useId } from "react";
import { useCategories, useSources } from "../api/api-queries.ts";
import {
  type AdvisoryFilters,
  PUBLISHED_WINDOWS,
  type PublishedWindow,
  SEVERITY_LABELS,
  selectedSeverities,
} from "../filters/advisory-filters.ts";
import { Checkbox } from "./checkbox.tsx";
import { FilterGroup } from "./filter-group.tsx";
import { ErrorState } from "./page-states.tsx";
import { Select } from "./select.tsx";

/**
 * The filter controls (ADR-0016), in the desktop sidebar and the phone sheet. They
 * only read `filters` and call `onChange`; the caller decides when the URL changes.
 */
export function FilterSidebar({
  filters,
  onChange,
  showCategory = true,
}: {
  filters: AdvisoryFilters;
  onChange: (next: AdvisoryFilters) => void;
  showCategory?: boolean;
}) {
  const categories = useCategories();
  const sources = useSources();
  const severities = selectedSeverities(filters);
  // The sidebar and the sheet can be in the page at once; their radios must not share a group.
  const publishedName = useId();
  const set = (patch: Partial<AdvisoryFilters>) => onChange({ ...filters, ...patch });

  // shortcut: no counts beside each severity; add them when the API returns them (ADR-0029).
  return (
    <div className="space-y-4">
      <FilterGroup title="Severity">
        {SEVERITIES.map((severity) => (
          <Checkbox
            key={severity}
            checked={severities.includes(severity)}
            onChange={(event) => {
              const next = event.target.checked
                ? [...severities, severity]
                : severities.filter((s) => s !== severity);
              set({ severity: next.length > 0 ? next.join(",") : undefined });
            }}
          >
            {SEVERITY_LABELS[severity]}
          </Checkbox>
        ))}
        <Checkbox
          className="mt-1"
          checked={filters.exploited === true}
          onChange={(event) => set({ exploited: event.target.checked || undefined })}
        >
          Exploited only
        </Checkbox>
      </FilterGroup>

      <FilterGroup title="Published">
        {(["any", ...Object.keys(PUBLISHED_WINDOWS)] as ("any" | PublishedWindow)[]).map((w) => (
          <label key={w} className="flex min-h-target items-center gap-2">
            <input
              type="radio"
              name={publishedName}
              checked={(filters.published ?? "any") === w}
              onChange={() => set({ published: w === "any" ? undefined : w })}
            />
            {w === "any" ? "Any time" : `Last ${w}`}
          </label>
        ))}
      </FilterGroup>

      {showCategory &&
        (categories.isError && !categories.data ? (
          <ErrorState
            what="Categories"
            error={categories.error}
            onRetry={() => void categories.refetch()}
          />
        ) : (
          <label className="block">
            <span className="mb-1 block font-medium">Category</span>
            <Select
              value={filters.category ?? ""}
              onChange={(event) => set({ category: event.target.value || undefined })}
            >
              <option value="">All Categories</option>
              {categories.data?.items.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
        ))}

      {sources.isError && !sources.data ? (
        <ErrorState what="Sources" error={sources.error} onRetry={() => void sources.refetch()} />
      ) : (
        <label className="block">
          <span className="mb-1 block font-medium">Source</span>
          <Select
            value={filters.source ?? ""}
            onChange={(event) => set({ source: event.target.value || undefined })}
          >
            <option value="">All Sources</option>
            {sources.data?.items
              .filter((s) => s.reportsAdvisories)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.attribution?.name ?? s.id}
                </option>
              ))}
          </Select>
        </label>
      )}

      <Checkbox
        checked={filters.possible === true}
        onChange={(event) => set({ possible: event.target.checked || undefined })}
      >
        Include possible matches
      </Checkbox>
    </div>
  );
}
