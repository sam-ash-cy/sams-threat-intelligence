import { Fragment, type HTMLAttributes, type ReactNode } from "react";
import { Card } from "./card.tsx";

export interface TableColumn<T> {
  label: string;
  /** Read out but not shown, for a column of buttons. */
  hideLabel?: boolean;
  /** This column names the row, so a screen reader reads it with every other cell. */
  rowHeader?: boolean;
  /** For both the header and the cells: `hidden md:table-cell` drops it on phones. */
  className?: string;
  cell: (row: T) => ReactNode;
}

/**
 * The one table of the site: a card, quiet column names, a hairline between rows. `detail`
 * adds a full-width row under a row, for what does not fit a column. Only a list whose whole
 * row is a link uses `LinkRowTable` instead.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  rowProps,
  detail,
  wide,
  boxed = true,
}: {
  /** What the table lists, for screen readers. */
  caption: string;
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowProps?: (row: T) => HTMLAttributes<HTMLTableRowElement> & { "data-row"?: boolean };
  detail?: (row: T) => ReactNode;
  /**
   * For many columns or long cells: the least width, such as `min-w-xl`. The text is smaller,
   * and with less room the table scrolls sideways while its first column stays.
   */
  wide?: string;
  /** False inside a card that is already there. */
  boxed?: boolean;
}) {
  const cellClass = (column: TableColumn<T>, at: number) =>
    `py-2.5 pr-3 last:pr-0 ${wide ? "align-top" : "align-middle"} ${wide && at === 0 ? "sticky left-0 bg-surface" : ""} ${column.className ?? ""}`;
  const table = (
    <table className={`w-full border-collapse text-left ${wide ? `text-dense ${wide}` : ""}`}>
      <caption className="sr-only">{caption}</caption>
      <thead className="text-dense text-text-secondary">
        <tr>
          {columns.map((c, at) => (
            <th key={c.label} scope="col" className={`${cellClass(c, at)} font-normal`}>
              {c.hideLabel ? <span className="sr-only">{c.label}</span> : c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const more = detail?.(row);
          const props = rowProps?.(row);
          return (
            <Fragment key={rowKey(row)}>
              <tr {...props} className={`border-hairline border-t ${props?.className ?? ""}`}>
                {columns.map((c, at) =>
                  c.rowHeader ? (
                    <th
                      key={c.label}
                      scope="row"
                      className={`${cellClass(c, at)} font-normal wrap-anywhere`}
                    >
                      {c.cell(row)}
                    </th>
                  ) : (
                    <td key={c.label} className={cellClass(c, at)}>
                      {c.cell(row)}
                    </td>
                  ),
                )}
              </tr>
              {more != null && (
                <tr>
                  <td colSpan={columns.length} className="pb-2.5">
                    {more}
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
  const content = wide ? (
    <section
      aria-label={caption}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
      tabIndex={0}
      className="overflow-x-auto"
    >
      {table}
    </section>
  ) : (
    table
  );
  return boxed ? <Card className="overflow-x-auto p-0! px-4!">{content}</Card> : content;
}
