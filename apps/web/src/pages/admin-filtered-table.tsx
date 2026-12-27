import { ADMIN_QUEUE_MAX } from "@sti/core";
import type { ComponentProps, ReactNode } from "react";
import { Button, type ButtonVariant } from "../ui/button.tsx";
import { countText } from "../ui/count-text.ts";
import { DataTable } from "../ui/data-table.tsx";
import { type ListFilter, ListFilters } from "../ui/list-filters.tsx";
import { EmptyState } from "../ui/page-states.tsx";
import { PagedRows } from "../ui/pagination.tsx";

/** What the Admin decided about a possible Match or a threat profile mention. */
export const DECISION_WORDS = { confirmed: "Confirmed", rejected: "Rejected" } as const;
export const DECISION_OPTIONS = Object.entries(DECISION_WORDS).map(([value, label]) => ({
  value,
  label,
}));

/**
 * A list of the Admin area that is loaded whole: its filters, then the rows that pass them, a
 * page at a time. `things` names the rows in the messages: "decisions".
 */
export function AdminFilteredTable<T>({
  items,
  passes,
  things,
  none,
  filters,
  filterLabel,
  queue = false,
  pageField,
  above,
  ...table
}: {
  items: readonly T[];
  passes: (item: T) => boolean;
  things: string;
  /** Shown when there is nothing to filter. */
  none: ReactNode;
  filters: readonly ListFilter[];
  filterLabel: string;
  /** The API sends at most `ADMIN_QUEUE_MAX` rows of this list, so say when it was cut. */
  queue?: boolean;
  pageField: string;
  /** Goes between the filters and the table, such as an action on every shown row. */
  above?: (shown: readonly T[]) => ReactNode;
} & Omit<ComponentProps<typeof DataTable<T>>, "rows">) {
  if (items.length === 0) return <EmptyState>{none}</EmptyState>;
  const shown = items.filter(passes);
  return (
    <>
      <ListFilters label={filterLabel} filters={filters} />
      {queue && items.length >= ADMIN_QUEUE_MAX && (
        <p className="text-dense text-text-secondary">
          Only the first {countText(ADMIN_QUEUE_MAX)} {things} are loaded, so the filter and pages
          cover those only.
        </p>
      )}
      {above?.(shown)}
      {shown.length === 0 ? (
        <EmptyState>
          No {things} pass {filters.length === 1 ? "this filter" : "these filters"}.
        </EmptyState>
      ) : (
        <PagedRows items={shown} field={pageField} label={table.caption}>
          {(rows) => <DataTable {...table} rows={rows} />}
        </PagedRows>
      )}
    </>
  );
}

/** The buttons at the end of a row. `about` names the row to a screen reader: "Confirm CVE-…". */
export function RowActions({
  about,
  disabled,
  actions,
}: {
  about: string;
  disabled: boolean;
  actions: readonly {
    label: string;
    onClick: () => void;
    variant?: ButtonVariant;
    loading?: boolean;
  }[];
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {actions.map(({ label, onClick, variant = "light", loading = false }) => (
        <Button
          key={label}
          variant={variant}
          loading={loading}
          disabled={disabled && !loading}
          aria-label={`${label} ${about}`}
          onClick={onClick}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
