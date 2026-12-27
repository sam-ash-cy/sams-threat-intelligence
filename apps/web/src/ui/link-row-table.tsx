import type { ReactNode } from "react";

/**
 * One table whose rows are each a single link, which a real `<table>` cannot have: the
 * Advisory and News tables. It shows its column names from a 672 px wide list up. Narrower,
 * a row stacks and each `CellLabel` shows instead, so a value never stands without its name.
 */
export interface LinkRowColumns {
  /** The grid's column widths, as `@2xl:grid-cols-[…]` classes. */
  widths: string;
  /** One name per column, in order. */
  labels: readonly string[];
  /** The last column is a date, which sits on the right. */
  dateLast?: boolean;
}

const GRID = "@2xl:grid @2xl:items-center @2xl:gap-3 @3xl:gap-4";

/** The white box, the column names, then the rows given as children. */
export function LinkRowTable({
  columns,
  busy = false,
  children,
}: {
  columns: LinkRowColumns;
  /** The rows are the last page's while the next one loads. */
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    // A container, so a row lays out by the list's width, not the window's (a filter panel beside it).
    <div
      aria-busy={busy || undefined}
      className="@container overflow-hidden rounded-button border border-hairline bg-surface aria-busy:opacity-60"
    >
      {/* Hidden from screen readers: each row says its own names. */}
      <div
        aria-hidden="true"
        className={`hidden border-divider border-b bg-surface-sunken px-4 py-2.5 font-semibold text-[12px] text-text-secondary ${GRID} ${columns.widths}`}
      >
        {columns.labels.map((label) => (
          <span key={label} className={columns.dateLast ? "last:text-right" : undefined}>
            {label}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}

/** The class of one row, on the link or box that holds its cells. */
export const linkRowClass = (columns: LinkRowColumns) =>
  `flex flex-wrap items-center gap-x-3 gap-y-1.5 border-divider border-b bg-surface px-4 text-text last:border-b-0 hover:bg-[#f7f9ff] ${GRID} ${columns.widths}`;

/** The class around a row and what is written under it: the row drops its own bottom line. */
export const rowWithDetailClass =
  "border-divider border-b bg-surface last:border-b-0 [&>a]:border-b-0";

/** Rows as a named list, for screen readers: each `<li>` draws the line, so its row does not. */
export function LinkRowList<T>({
  label,
  items,
  itemKey,
  children,
}: {
  label: string;
  items: readonly T[];
  itemKey: (item: T) => string;
  children: (item: T) => ReactNode;
}) {
  return (
    <ul aria-label={label}>
      {items.map((item) => (
        <li key={itemKey(item)} className="border-divider border-b last:border-b-0">
          {children(item)}
        </li>
      ))}
    </ul>
  );
}

/** A cell's own name: shown when the row stacks, and only read out under the column names. */
export function CellLabel({ children }: { children: string }) {
  return <span className="text-text-secondary @2xl:sr-only">{children}: </span>;
}
