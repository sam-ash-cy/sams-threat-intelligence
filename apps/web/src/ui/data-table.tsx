import { Fragment, type HTMLAttributes, type ReactNode } from "react";
import { Card } from "./card.tsx";

export interface TableColumn<T> {
  label: string;
  /** Read out but not shown, for a column of buttons. */
  hideLabel?: boolean;
  /** For both the header and the cells: `hidden md:table-cell` drops it on phones. */
  className?: string;
  cell: (row: T) => ReactNode;
}

/**
 * The house table, as on the Products page: a card, quiet column names, a hairline between
 * rows. `detail` adds a full-width row under a row, for what does not fit a column.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  rowProps,
  detail,
}: {
  /** What the table lists, for screen readers. */
  caption: string;
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowProps?: (row: T) => HTMLAttributes<HTMLTableRowElement> & { "data-row"?: boolean };
  detail?: (row: T) => ReactNode;
}) {
  return (
    <Card className="overflow-x-auto p-0! px-4!">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-dense text-text-secondary">
          <tr>
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className={`py-2.5 pr-3 font-normal ${c.className ?? ""}`}
              >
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
                  {columns.map((c) => (
                    <td key={c.label} className={`py-2.5 pr-3 align-middle ${c.className ?? ""}`}>
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
                {more != null && (
                  <tr>
                    <td colSpan={columns.length} className="pr-3 pb-2.5">
                      {more}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
