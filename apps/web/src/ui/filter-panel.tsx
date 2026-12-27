import {
  type CategoryListResponse,
  MAX_SOURCES_PER_FILTER,
  SEVERITIES,
  SEVERITY_LABELS,
  type Severity,
} from "@sti/core";
import type { ReactNode } from "react";
import { useCategories, useSources } from "../api/api-queries.ts";
import {
  type AdvisoryFilters,
  PUBLISHED_OPTIONS,
  selectedSeverities,
  selectedSources,
  toggleInList,
} from "../filters/advisory-filters.ts";
import { Button } from "./button.tsx";
import { Checkbox, ChoiceGroup, SegmentedControl } from "./choice-group.tsx";
import { countText } from "./count-text.ts";
import { ErrorState } from "./page-states.tsx";
import { Select } from "./select.tsx";
import { SeverityScore } from "./severity-score.tsx";
import { LongOptionList } from "./show-more.tsx";
import { Switch } from "./switch.tsx";

type CategoryItem = CategoryListResponse["items"][number];

/**
 * A Category the filter can pick: one with Products somewhere under it, or a filter of
 * its own (an advisory-filter Category that no other lists as its parent). Feed-only
 * Categories and empty groups would only ever show an empty list.
 */
export function listsAdvisories(
  c: Pick<CategoryItem, "kind" | "slug" | "totalProductCount">,
  _index: number,
  all: readonly Pick<CategoryItem, "parents">[],
): boolean {
  if (c.totalProductCount > 0) return true;
  return c.kind === "advisory-filter" && !all.some((o) => o.parents.some((p) => p.slug === c.slug));
}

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
  ranked = false,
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
  /** A Fix this first list: it shows possible matches apart already and cannot filter by Source. */
  ranked?: boolean;
  extra?: ReactNode;
  onReset?: () => void;
}) {
  const categories = useCategories();
  const sources = useSources();
  const severities = selectedSeverities(filters);
  const picked = selectedSources(filters);
  const set = (patch: Partial<AdvisoryFilters>) => onChange({ ...filters, ...patch });

  return (
    <div className="space-y-6">
      {extra}
      <ChoiceGroup name="Severity">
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
                    {countText(counts[severity])}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </ChoiceGroup>

      <ChoiceGroup name="Published">
        <SegmentedControl
          value={filters.published ?? "any"}
          options={PUBLISHED_OPTIONS}
          onChange={(w) => set({ published: w === "any" ? undefined : w })}
        />
      </ChoiceGroup>

      <div className="space-y-1">
        {showExploited && (
          <Switch
            checked={filters.exploited === true}
            onCheckedChange={(on) => set({ exploited: on || undefined })}
          >
            Exploited only
          </Switch>
        )}
        {!ranked && (
          <Switch
            checked={filters.possible === true}
            onCheckedChange={(on) => set({ possible: on || undefined })}
          >
            Include possible matches
          </Switch>
        )}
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
              {categories.data?.items.filter(listsAdvisories).map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
        ))}

      {ranked ? null : sources.isError && !sources.data ? (
        <ErrorState what="Sources" error={sources.error} onRetry={() => void sources.refetch()} />
      ) : (
        <ChoiceGroup name="Source">
          <p className="mb-1 text-dense text-text-secondary">
            Pick up to {MAX_SOURCES_PER_FILTER}; an Advisory from any of them shows.
          </p>
          <LongOptionList
            options={sources.data?.items.filter((s) => s.reportsAdvisories) ?? []}
            nameOf={(s) => s.attribution?.name ?? s.id}
            isSelected={(s) => picked.includes(s.id)}
            noun="sources"
          >
            {(shown) => (
              <div className="space-y-0.5">
                {shown.map((s) => {
                  const on = picked.includes(s.id);
                  return (
                    <Checkbox
                      key={s.id}
                      checked={on}
                      disabled={!on && picked.length >= MAX_SOURCES_PER_FILTER}
                      onChange={() => set({ source: toggleInList(picked, s.id) })}
                    >
                      {s.attribution?.name ?? s.id}
                    </Checkbox>
                  );
                })}
              </div>
            )}
          </LongOptionList>
        </ChoiceGroup>
      )}

      {onReset && (
        <Button className="w-full" onClick={onReset}>
          Reset filters
        </Button>
      )}
    </div>
  );
}
