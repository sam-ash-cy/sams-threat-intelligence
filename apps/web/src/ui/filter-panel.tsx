import { SEVERITIES, type Severity } from "@sti/core";
import type { ReactNode } from "react";
import { useCategories, useSources } from "../api/api-queries.ts";
import {
  type AdvisoryFilters,
  PUBLISHED_WINDOWS,
  type PublishedWindow,
  SEVERITY_LABELS,
  selectedSeverities,
} from "../filters/advisory-filters.ts";
import { Button } from "./button.tsx";
import { ErrorState } from "./page-states.tsx";
import { Select } from "./select.tsx";
import { SeverityScore } from "./severity-score.tsx";
import { Switch } from "./switch.tsx";

/** What each severity button's square says: the score it starts at. */
const SEVERITY_FLOOR: Record<Severity, string> = {
  critical: "9+",
  high: "7+",
  medium: "4+",
  low: "0.1+",
  unscored: "–",
};
const PRESSED: Record<Severity, string> = {
  critical: "aria-pressed:border-critical aria-pressed:bg-critical/8",
  high: "aria-pressed:border-high aria-pressed:bg-high/8",
  medium: "aria-pressed:border-medium aria-pressed:bg-medium/8",
  low: "aria-pressed:border-low aria-pressed:bg-low/8",
  unscored: "aria-pressed:border-text-secondary aria-pressed:bg-unscored",
};

/**
 * The filter controls, in the left panel and the phone sheet: severity buttons with how many
 * Advisories each would show, when it was published, the Exploited and possible-match toggles,
 * Category and Source, and Reset when `onReset` is given. They only read `filters` and call `onChange`; the caller
 * decides when the URL changes. `extra` is a page's own control, at the top (the home page's
 * Everything or Following).
 */
export function FilterPanel({
  filters,
  onChange,
  counts,
  showCategory = true,
  showExploited = true,
  extra,
  onReset,
}: {
  filters: AdvisoryFilters;
  onChange: (next: AdvisoryFilters) => void;
  /** How many Advisories each severity has, with every other filter on. */
  counts?: Record<Severity, number> | undefined;
  showCategory?: boolean;
  /** False where every Advisory listed is exploited, such as the Exploited page. */
  showExploited?: boolean;
  extra?: ReactNode;
  onReset?: () => void;
}) {
  const categories = useCategories();
  const sources = useSources();
  const severities = selectedSeverities(filters);
  const set = (patch: Partial<AdvisoryFilters>) => onChange({ ...filters, ...patch });

  return (
    <div className="space-y-6">
      {extra}
      <fieldset>
        <legend className="mb-2.5 font-semibold text-dense">Severity</legend>
        <div className="space-y-2">
          {SEVERITIES.map((severity) => {
            const on = severities.includes(severity);
            return (
              <button
                key={severity}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = on
                    ? severities.filter((s) => s !== severity)
                    : [...severities, severity];
                  set({ severity: next.length > 0 ? next.join(",") : undefined });
                }}
                className={`flex min-h-12 w-full items-center gap-3 rounded-control border-2 border-hairline bg-surface px-2 text-left hover:border-border ${PRESSED[severity]}`}
              >
                <span aria-hidden="true" className="flex shrink-0">
                  <SeverityScore severity={severity} size="medium">
                    {SEVERITY_FLOOR[severity]}
                  </SeverityScore>
                </span>
                <span className="flex-1 font-semibold">{SEVERITY_LABELS[severity]}</span>
                {counts && (
                  <span className="font-mono text-dense text-text-secondary tabular-nums">
                    <span className="sr-only">, </span>
                    {counts[severity].toLocaleString("en")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2.5 font-semibold text-dense">Published</legend>
        <SegmentedControl
          value={filters.published ?? "any"}
          options={(["any", ...Object.keys(PUBLISHED_WINDOWS)] as ("any" | PublishedWindow)[]).map(
            (w) => ({
              value: w,
              label: w === "any" ? "Any" : w,
              name: w === "any" ? "Any time" : `Last ${w}`,
            }),
          )}
          onChange={(w) => set({ published: w === "any" ? undefined : w })}
        />
      </fieldset>

      <div className="space-y-1">
        {showExploited && (
          <Switch
            checked={filters.exploited === true}
            onCheckedChange={(on) => set({ exploited: on || undefined })}
          >
            Exploited only
          </Switch>
        )}
        <Switch
          checked={filters.possible === true}
          onCheckedChange={(on) => set({ possible: on || undefined })}
        >
          Include possible matches
        </Switch>
      </div>

      {showCategory &&
        (categories.isError && !categories.data ? (
          <ErrorState
            what="Categories"
            error={categories.error}
            onRetry={() => void categories.refetch()}
          />
        ) : (
          <label className="block">
            <span className="mb-1.5 block font-semibold text-dense">Category</span>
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
          <span className="mb-1.5 block font-semibold text-dense">Source</span>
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

      {onReset && (
        <Button className="w-full" onClick={onReset}>
          Reset filters
        </Button>
      )}
    </div>
  );
}

/**
 * One choice of a few, as joined buttons; the chosen one is raised. The group's name comes
 * from its fieldset's legend; `name` is an option's full name for screen readers.
 */
export function SegmentedControl<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V;
  options: { value: V; label: string; name?: string }[];
  onChange: (next: V) => void;
}) {
  return (
    <div className="flex rounded-control bg-page p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={o.name}
          onClick={() => onChange(o.value)}
          className="min-h-8 flex-1 rounded-[7px] px-1 font-semibold text-dense text-text-secondary hover:text-text aria-pressed:bg-surface aria-pressed:text-text aria-pressed:shadow-raised"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
