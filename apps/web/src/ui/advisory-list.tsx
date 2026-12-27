import { ADVISORY_CSV_MAX_ROWS } from "@sti/core";
import { type ReactNode, type RefObject, useRef } from "react";
import { useAdvisoryList, useBulletinList, type useProductFixes } from "../api/api-queries.ts";
import { isLongQuery, readApiText } from "../api/read-api.ts";
import { SORT_LABELS } from "../filters/advisory-filters.ts";
import { AdvisoryTableRow, advisoryColumns } from "./advisory-table.tsx";
import { BULLETIN_COLUMNS, BulletinRow, bulletinKey } from "./bulletin-row.tsx";
import { Button, buttonClass } from "./button.tsx";
import { countOf, countText } from "./count-text.ts";
import { DownloadIcon } from "./icons.tsx";
import { type LinkRowColumns, LinkRowTable } from "./link-row-table.tsx";
import { EmptyState, ErrorState, OutdatedNotice, SkeletonRows } from "./page-states.tsx";
import { PAGE_SIZE, Pagination, usePageNumber } from "./pagination.tsx";
import { saveCsv } from "./save-csv.ts";
import { Toolbar } from "./toolbar.tsx";

type ListQuery =
  | ReturnType<typeof useAdvisoryList>
  | ReturnType<typeof useBulletinList>
  | ReturnType<typeof useProductFixes>;

/** Which page of a list is shown: the URL field that holds it, and its number. */
export type ListPage = { field: string; page: number };

interface PagedListProps {
  query: ListQuery;
  columns: LinkRowColumns;
  label: string;
  empty: ReactNode;
  more?: ReactNode;
  paging: ListPage;
  size: number;
  top: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * One page of a list, with loading, empty and error states, and `Pagination` under it.
 * `more` replaces the pagination, for a short list that links to its full one.
 */
export function PagedList({
  toolbar,
  ...list
}: Omit<PagedListProps, "top" | "size"> & {
  /** Rows on a page: the list's `limit`. */
  size?: number;
  /** Shown over the list in every state, so its filters and sort stay while it loads or fails. */
  toolbar?: ReactNode;
}) {
  const top = useRef<HTMLElement>(null);
  // One wrapper in every state, so the toolbar never remounts and keeps its focus.
  return (
    <section ref={top} aria-label={list.label} className="scroll-mt-24 space-y-3">
      {toolbar}
      <PagedListBody size={PAGE_SIZE} {...list} top={top} />
    </section>
  );
}

function PagedListBody({
  query,
  columns,
  label,
  empty,
  more,
  paging,
  size,
  top,
  children,
}: PagedListProps) {
  if (query.isPending) return <SkeletonRows />;
  if (!query.data)
    return <ErrorState what={label} error={query.error} onRetry={() => query.refetch()} />;
  const outdated = query.isRefetchError && <OutdatedNotice what={label} onRetry={query.refetch} />;
  const { items, total } = query.data;
  const pager = (
    <Pagination
      page={paging.page}
      total={total}
      field={paging.field}
      size={size}
      label={label}
      top={top}
    />
  );
  if (items.length === 0)
    return (
      <>
        {outdated}
        <EmptyState>{total > 0 ? "No rows on this page." : empty}</EmptyState>
        {total > 0 && pager}
      </>
    );
  return (
    <>
      {outdated}
      <LinkRowTable columns={columns} busy={query.isPlaceholderData}>
        {children}
      </LinkRowTable>
      {more !== undefined ? more : pager}
    </>
  );
}

/**
 * Advisories in the query's sort as a table, a page at a time, with loading, empty and
 * error states. Over them a `Toolbar`: the count, the sort, the page's `controls`, and
 * Export CSV of the rows shown.
 */
export function AdvisoryList({
  params,
  empty,
  more,
  controls,
  dateColumn,
  pageField = "page",
}: {
  params: URLSearchParams;
  empty: ReactNode;
  more?: ReactNode;
  controls?: ReactNode;
  /** The URL field that holds the page, when a page shows more than one paged list. */
  pageField?: string;
  /** The date shown on each row; by default the sort's own (added to KEV when sorted by it). */
  dateColumn?: "published" | "exploited";
}) {
  const page = usePageNumber(pageField);
  const query = useAdvisoryList(params, more === undefined ? page : 1);
  const sort = params.get("sort");
  const sortedBy = sort === "exploited" || sort === "score" ? sort : "published";
  const date = dateColumn ?? (sortedBy === "exploited" ? "exploited" : "published");
  const total = query.data?.total ?? 0;
  const csv = new URLSearchParams(params);
  csv.delete("limit");
  csv.delete("cursor");
  return (
    <PagedList
      query={query}
      columns={advisoryColumns(date)}
      label="Advisories"
      empty={empty}
      more={more}
      paging={{ field: pageField, page }}
      size={Number(params.get("limit") ?? PAGE_SIZE)}
      toolbar={
        <Toolbar
          count={query.data ? resultCount(total) : "Advisories"}
          detail={SORT_LABELS[sortedBy]}
          controls={controls}
          actions={<ExportCsv params={csv} total={total} />}
        />
      }
    >
      {query.data?.items.map((advisory) => (
        <AdvisoryTableRow key={advisory.id} advisory={advisory} date={date} />
      ))}
    </PagedList>
  );
}

/** A plain download link, or a button when the query is too long for a link's URL. */
function ExportCsv({ params, total }: { params: URLSearchParams; total: number }) {
  const title = `Saves every advisory in this list, up to ${countText(ADVISORY_CSV_MAX_ROWS)}, as a CSV file`;
  const label = (
    <>
      <DownloadIcon />
      Export CSV
    </>
  );
  if (isLongQuery(params.toString())) {
    return (
      <Button
        title={title}
        disabled={total === 0}
        onClick={() => saveCsv("advisories.csv", () => readApiText("/api/advisories.csv", params))}
      >
        {label}
      </Button>
    );
  }
  return (
    <a
      href={`/api/advisories.csv?${params}`}
      download="advisories.csv"
      title={title}
      aria-disabled={total === 0 || undefined}
      onClick={(event) => total === 0 && event.preventDefault()}
      className={buttonClass()}
    >
      {label}
    </a>
  );
}

export const resultCount = (n: number) => countOf(n, "advisory", "advisories");

/** Bulletins (shown as News), newest first, a page at a time. */
export function BulletinList({
  params,
  empty,
  more,
  pageField = "page",
}: {
  params: URLSearchParams;
  empty: ReactNode;
  more?: ReactNode;
  /** The URL field that holds the page, when a page shows more than one paged list. */
  pageField?: string;
}) {
  const page = usePageNumber(pageField);
  const query = useBulletinList(params, more === undefined ? page : 1);
  return (
    <PagedList
      query={query}
      columns={BULLETIN_COLUMNS}
      label="News"
      empty={empty}
      more={more}
      paging={{ field: pageField, page }}
      size={Number(params.get("limit") ?? PAGE_SIZE)}
    >
      {query.data?.items.map((bulletin) => (
        <BulletinRow key={bulletinKey(bulletin)} bulletin={bulletin} />
      ))}
    </PagedList>
  );
}
