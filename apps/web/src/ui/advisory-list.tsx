import { ADVISORY_CSV_MAX_ROWS } from "@sti/core";
import { type ReactNode, useRef, useState } from "react";
import { useAdvisoryList, useBulletinList, type useProductFixes } from "../api/api-queries.ts";
import { SORT_LABELS } from "../filters/advisory-filters.ts";
import { AdvisoryTableHead, AdvisoryTableRow } from "./advisory-table.tsx";
import { BulletinRow, BulletinTableHead } from "./bulletin-row.tsx";
import { buttonClass } from "./button.tsx";
import { DownloadIcon } from "./icons.tsx";
import { EmptyState, ErrorState, OutdatedNotice, SkeletonRows } from "./page-states.tsx";
import { Pager } from "./pager.tsx";
import { Toolbar } from "./toolbar.tsx";

type ListQuery =
  | ReturnType<typeof useAdvisoryList>
  | ReturnType<typeof useBulletinList>
  | ReturnType<typeof useProductFixes>;

/**
 * A list paged by cursor, with loading, empty and error states, and a `Pager`
 * under it. `more` replaces the pager, for a short list that links to its full one.
 */
export function PagedList({
  query,
  label,
  empty,
  more,
  toolbar,
  paging,
  children,
}: {
  query: ListQuery;
  label: string;
  empty: ReactNode;
  more?: ReactNode;
  /** Shown over the list in every state, so its filters and sort stay while it loads or fails. */
  toolbar?: ReactNode;
  /** One page at a time with Previous and Next, instead of Show more adding pages below. */
  paging?: Paging | undefined;
  children: ReactNode;
}) {
  // One wrapper in every state, so the toolbar never remounts and keeps its focus.
  return (
    <section aria-label={label} className="space-y-3">
      {toolbar}
      <PagedListBody query={query} label={label} empty={empty} more={more} paging={paging}>
        {children}
      </PagedListBody>
    </section>
  );
}

function PagedListBody({
  query,
  label,
  empty,
  more,
  paging,
  children,
}: {
  query: ListQuery;
  label: string;
  empty: ReactNode;
  more?: ReactNode;
  paging?: Paging | undefined;
  children: ReactNode;
}) {
  if (query.isPending) return <SkeletonRows />;
  if (!query.data)
    return <ErrorState what={label} error={query.error} onRetry={() => query.refetch()} />;
  const outdated = query.isRefetchError && <OutdatedNotice what={label} onRetry={query.refetch} />;
  const first = query.data.pages[0];
  if (first?.items.length === 0)
    return (
      <>
        {outdated}
        <EmptyState>{empty}</EmptyState>
      </>
    );
  return (
    <>
      {outdated}
      {/* A container, so a row lays out by the list's width, not the window's (a narrow aside). */}
      <div
        aria-busy={query.isPlaceholderData || undefined}
        className="@container overflow-hidden rounded-button border border-hairline bg-surface aria-busy:opacity-60"
      >
        {children}
      </div>
      {more !== undefined ? (
        more
      ) : query.isFetchNextPageError ? (
        <ErrorState
          what={`more ${label}`}
          error={query.error}
          onRetry={() => query.fetchNextPage()}
          retrying={query.isFetchingNextPage}
        />
      ) : (
        <Pager
          {...(paging === undefined
            ? { shown: query.data.pages.reduce((n, page) => n + page.items.length, 0) }
            : {
                from: rowsBefore(query.data.pages, paging.index) + 1,
                shown: rowsBefore(query.data.pages, paging.index + 1),
                onPrevious: paging.index > 0 ? () => paging.onIndex(paging.index - 1) : null,
              })}
          total={first && "total" in first ? first.total : undefined}
          hasMore={
            paging === undefined
              ? query.hasNextPage
              : paging.index < query.data.pages.length - 1 || query.hasNextPage
          }
          loading={query.isFetchingNextPage}
          onMore={() => {
            if (paging === undefined) return void query.fetchNextPage();
            const next = paging.index + 1;
            if (next < (query.data?.pages.length ?? 0)) return paging.onIndex(next);
            void query.fetchNextPage().then((result) => {
              if ((result.data?.pages.length ?? 0) > next) paging.onIndex(next);
            });
          }}
        />
      )}
    </>
  );
}

type Paging = { index: number; onIndex: (index: number) => void };

const rowsBefore = (pages: readonly { items: readonly unknown[] }[], index: number) =>
  pages.slice(0, index).reduce((n, page) => n + page.items.length, 0);

/**
 * Advisories in the query's sort as a table, paged by cursor, with loading, empty and
 * error states. Over them a `Toolbar`: the count, the sort, the page's `controls`, and
 * Export CSV of the rows shown.
 */
export function AdvisoryList({
  params,
  empty,
  more,
  controls,
  dateColumn,
}: {
  params: URLSearchParams;
  empty: ReactNode;
  more?: ReactNode;
  controls?: ReactNode;
  /** The date shown on each row; by default the sort's own (added to KEV when sorted by it). */
  dateColumn?: "published" | "exploited";
}) {
  const query = useAdvisoryList(params);
  const sort = params.get("sort");
  const sortedBy = sort === "exploited" || sort === "score" ? sort : "published";
  const date = dateColumn ?? (sortedBy === "exploited" ? "exploited" : "published");
  const total = query.data?.pages[0]?.total ?? 0;
  // The page shown, back to the first whenever the filters change.
  const key = params.toString();
  const [paging, setPaging] = useState({ key, index: 0 });
  const pages = query.data?.pages ?? [];
  const index = paging.key === key ? Math.min(paging.index, Math.max(pages.length - 1, 0)) : 0;
  const top = useRef<HTMLDivElement>(null);
  const csv = new URLSearchParams(params);
  csv.delete("limit");
  csv.delete("cursor");
  return (
    <div ref={top} className="scroll-mt-24">
      <PagedList
        query={query}
        label="Advisories"
        empty={empty}
        more={more}
        paging={
          more === undefined
            ? {
                index,
                onIndex: (next) => {
                  setPaging({ key, index: next });
                  top.current?.scrollIntoView({ block: "start" });
                },
              }
            : undefined
        }
        toolbar={
          <Toolbar
            count={query.data ? resultCount(total) : "Advisories"}
            detail={SORT_LABELS[sortedBy]}
            controls={controls}
            actions={
              <a
                href={`/api/advisories.csv?${csv}`}
                download="advisories.csv"
                title={`Saves every advisory in this list, up to ${ADVISORY_CSV_MAX_ROWS.toLocaleString("en")}, as a CSV file`}
                aria-disabled={total === 0 || undefined}
                onClick={(event) => total === 0 && event.preventDefault()}
                className={buttonClass()}
              >
                <DownloadIcon />
                Export CSV
              </a>
            }
          />
        }
      >
        <AdvisoryTableHead date={date} />
        {pages[index]?.items.map((advisory) => (
          <AdvisoryTableRow key={advisory.id} advisory={advisory} date={date} />
        ))}
      </PagedList>
    </div>
  );
}

export const resultCount = (n: number) =>
  `${n.toLocaleString("en")} ${n === 1 ? "advisory" : "advisories"}`;

/** Bulletins (shown as News), newest first, paged by cursor. */
export function BulletinList({
  params,
  empty,
  more,
}: {
  params: URLSearchParams;
  empty: ReactNode;
  more?: ReactNode;
}) {
  const query = useBulletinList(params);
  return (
    <PagedList query={query} label="News" empty={empty} more={more}>
      <BulletinTableHead />
      {query.data?.pages.flatMap((page) =>
        page.items.map((bulletin) => (
          <BulletinRow
            key={`${bulletin.source.id} ${bulletin.url} ${bulletin.title}`}
            bulletin={bulletin}
          />
        )),
      )}
    </PagedList>
  );
}
