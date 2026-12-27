import { useLocation, useNavigate } from "@tanstack/react-router";
import { Button } from "./button.tsx";
import { FilterChip } from "./filter-chip.tsx";
import { SearchInput } from "./search-input.tsx";
import { Select } from "./select.tsx";
import { TextInput } from "./text-input.tsx";

export type ListFilter = { key: string; label: string } & (
  | { type: "select"; options: readonly { value: string; label: string }[] }
  | { type: "text"; placeholder?: string }
  | { type: "date" }
);

/** The filters' values from the URL, "" for each one not set. */
export function useListFilters<K extends string>(keys: readonly K[]): Record<K, string> {
  const search = useLocation({ select: (l) => l.search as Record<string, unknown> });
  // The router reads "2026" as a number and "true" as a boolean: filters are text.
  return Object.fromEntries(
    keys.map((k) => [k, search[k] === undefined || search[k] === null ? "" : String(search[k])]),
  ) as Record<K, string>;
}

/**
 * A list's filters, kept in the URL so a filtered list can be shared and Back returns to it.
 * A change starts the list again at page 1 (the router's `startListsAgainOnChange`), and
 * keeps the window where it is. Each set filter shows as a chip that removes it, but not
 * one that `isApplied` says the list ignores, such as half a country code.
 */
export function ListFilters({
  label,
  filters,
  isApplied = (_, value) => value !== "",
}: {
  label: string;
  filters: readonly ListFilter[];
  isApplied?: (key: string, value: string) => boolean;
}) {
  const navigate = useNavigate();
  const values = useListFilters(filters.map((f) => f.key));
  const set = (changes: Record<string, string>) =>
    void navigate({
      to: ".",
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v || undefined])),
      }),
      replace: true,
      resetScroll: false,
    } as never);
  const active = filters.filter((f) => isApplied(f.key, values[f.key] ?? ""));
  const shown = (f: ListFilter) =>
    f.type === "select"
      ? (f.options.find((o) => o.value === values[f.key])?.label ?? values[f.key])
      : values[f.key];
  return (
    <search aria-label={label} className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        {filters.map((f) => {
          const id = `filter-${f.key}`;
          return (
            <div key={f.key} className={f.type === "text" ? "w-full sm:w-64" : "w-full sm:w-48"}>
              <label htmlFor={id} className="mb-1 block text-dense text-text-secondary">
                {f.label}
              </label>
              {f.type === "select" ? (
                <Select
                  id={id}
                  value={values[f.key]}
                  onChange={(e) => set({ [f.key]: e.target.value })}
                >
                  <option value="">All</option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : f.type === "text" ? (
                <SearchInput
                  id={id}
                  aria-label={f.label}
                  placeholder={f.placeholder}
                  value={values[f.key]}
                  onChange={(e) => set({ [f.key]: e.target.value })}
                />
              ) : (
                <TextInput
                  id={id}
                  type="date"
                  value={values[f.key]}
                  onChange={(e) => set({ [f.key]: e.target.value })}
                />
              )}
            </div>
          );
        })}
      </div>
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((f) => (
            <FilterChip
              key={f.key}
              label={`${f.label}: ${shown(f)}`}
              onRemove={() => set({ [f.key]: "" })}
            />
          ))}
          <Button
            variant="quiet"
            onClick={() => set(Object.fromEntries(filters.map((f) => [f.key, ""])))}
          >
            Reset filters
          </Button>
        </div>
      )}
    </search>
  );
}

/** Rows whose text has every word of `q`, ignoring case. */
export function matchesText(q: string, ...texts: (string | null | undefined)[]): boolean {
  const hay = texts.join(" ").toLowerCase();
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}
