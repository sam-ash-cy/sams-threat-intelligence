import { SEVERITIES, type Severity } from "@sti/core";
import { useCategories, useSources } from "../api/api-queries.ts";
import {
  type AdvisoryFilters,
  PUBLISHED_WINDOWS,
  type PublishedWindow,
  selectedSeverities,
} from "../filters/advisory-filters.ts";

const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  unscored: "Unscored",
};

/**
 * The 240 px filter sidebar (ADR-0016). It only reads and writes `filters`; the
 * page keeps them in its URL.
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
  const set = (patch: Partial<AdvisoryFilters>) => onChange({ ...filters, ...patch });

  // shortcut: no counts beside each severity; add them when the API returns them (ADR-0029).
  return (
    <aside aria-label="Filters" className="w-full shrink-0 space-y-4 md:w-60">
      <fieldset>
        <legend className="mb-1 font-medium">Severity</legend>
        {SEVERITIES.map((severity) => (
          <label key={severity} className="flex min-h-6 items-center gap-2">
            <input
              type="checkbox"
              checked={severities.includes(severity)}
              onChange={(event) => {
                const next = event.target.checked
                  ? [...severities, severity]
                  : severities.filter((s) => s !== severity);
                set({ severity: next.length > 0 ? next.join(",") : undefined });
              }}
            />
            {SEVERITY_LABELS[severity]}
          </label>
        ))}
        <label className="mt-1 flex min-h-6 items-center gap-2">
          <input
            type="checkbox"
            checked={filters.exploited === true}
            onChange={(event) => set({ exploited: event.target.checked || undefined })}
          />
          Exploited only
        </label>
      </fieldset>

      <fieldset>
        <legend className="mb-1 font-medium">Published</legend>
        {(["any", ...Object.keys(PUBLISHED_WINDOWS)] as ("any" | PublishedWindow)[]).map((w) => (
          <label key={w} className="flex min-h-6 items-center gap-2">
            <input
              type="radio"
              name="published"
              checked={(filters.published ?? "any") === w}
              onChange={() => set({ published: w === "any" ? undefined : w })}
            />
            {w === "any" ? "Any time" : `Last ${w}`}
          </label>
        ))}
      </fieldset>

      {showCategory && (
        <label className="block">
          <span className="mb-1 block font-medium">Category</span>
          <select
            className="min-h-8 w-full rounded-[6px] border border-border bg-surface px-2"
            value={filters.category ?? ""}
            onChange={(event) => set({ category: event.target.value || undefined })}
          >
            <option value="">All Categories</option>
            {categories.data?.items.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className="mb-1 block font-medium">Source</span>
        <select
          className="min-h-8 w-full rounded-[6px] border border-border bg-surface px-2"
          value={filters.source ?? ""}
          onChange={(event) => set({ source: event.target.value || undefined })}
        >
          <option value="">All Sources</option>
          {sources.data?.items.map((s) => (
            <option key={s.id} value={s.id}>
              {s.attribution?.name ?? s.id}
            </option>
          ))}
        </select>
      </label>

      <label className="flex min-h-6 items-center gap-2">
        <input
          type="checkbox"
          checked={filters.possible === true}
          onChange={(event) => set({ possible: event.target.checked || undefined })}
        />
        Include possible matches
      </label>
    </aside>
  );
}
