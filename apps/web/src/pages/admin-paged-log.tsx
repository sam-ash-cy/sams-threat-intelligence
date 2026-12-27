import { keepPreviousData, type QueryKey, useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { DataTable } from "../ui/data-table.tsx";
import { type ListFilter, ListFilters, useListFilters } from "../ui/list-filters.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { PAGE_SIZE, usePageNumber, WithPagination } from "../ui/pagination.tsx";
import { useAfterTyping } from "../ui/use-after-typing.ts";

/**
 * A log that the server filters and sends a page at a time: every row is searched, not only
 * the loaded ones. The filters live in the URL; `isApplied` tells which of them the server uses.
 */
export function AdminPagedLog<T, K extends string>({
  queryKey,
  read,
  filters,
  typed,
  isApplied,
  what,
  filterLabel,
  none,
  noneLeft,
  pageField,
  ...table
}: {
  queryKey: QueryKey;
  read: (
    query: Record<K, string> & { offset: number },
  ) => Promise<{ items: readonly T[]; total: number }>;
  filters: readonly (ListFilter & { key: K })[];
  /** The filter that is typed, so the server is asked only once the typing stops. */
  typed: K;
  isApplied: (key: string, value: string) => boolean;
  /** Names the log when it cannot load: "the audit log". */
  what: string;
  filterLabel: string;
  none: string;
  noneLeft: string;
  pageField: string;
} & Omit<ComponentProps<typeof DataTable<T>>, "rows">) {
  const values = useListFilters(filters.map((f) => f.key));
  const page = usePageNumber(pageField);
  const settled = useAfterTyping(values[typed].trim());
  const query = { ...values, [typed]: settled, offset: (page - 1) * PAGE_SIZE };
  const log = useQuery({
    queryKey: [...queryKey, query],
    queryFn: () => read(query),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <ListFilters label={filterLabel} isApplied={isApplied} filters={filters} />
      <QueryState query={log} what={what}>
        {({ items, total }) =>
          total === 0 ? (
            <EmptyState>
              {filters.some((f) => isApplied(f.key, values[f.key])) ? noneLeft : none}
            </EmptyState>
          ) : (
            <WithPagination page={page} total={total} field={pageField} label={table.caption}>
              <DataTable {...table} rows={items} />
            </WithPagination>
          )
        }
      </QueryState>
    </>
  );
}
