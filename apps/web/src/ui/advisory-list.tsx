import type { ReactNode } from "react";
import { useAdvisoryList, useBulletinList, type useProductFixes } from "../api/api-queries.ts";
import { SORT_LABELS } from "../filters/advisory-filters.ts";
import { advisoriesToCsv, downloadText } from "./advisory-csv.ts";
import { AdvisoryTableHead, AdvisoryTableRow } from "./advisory-table.tsx";
import { BulletinRow } from "./bulletin-row.tsx";
import { Button } from "./button.tsx";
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
  children,
}: {
  query: ListQuery;
  label: string;
  empty: ReactNode;
  more?: ReactNode;
  /** Shown over the list in every state, so its filters and sort stay while it loads or fails. */
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  // One wrapper in every state, so the toolbar never remounts and keeps its focus.
  return (
    <section aria-label={label} className="space-y-3">
      {toolbar}
      <PagedListBody query={query} label={label} empty={empty} more={more}>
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
  children,
}: {
  query: ListQuery;
  label: string;
  empty: ReactNode;
  more?: ReactNode;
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
      <div className="@container overflow-hidden rounded-button border border-hairline bg-surface">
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
          shown={query.data.pages.reduce((n, page) => n + page.items.length, 0)}
          total={first && "total" in first ? first.total : undefined}
          hasMore={query.hasNextPage}
          loading={query.isFetchingNextPage}
          onMore={() => query.fetchNextPage()}
        />
      )}
    </>
  );
}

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
}: {
  params: URLSearchParams;
  empty: ReactNode;
  more?: ReactNode;
  controls?: ReactNode;
}) {
  const query = useAdvisoryList(params);
  const byExploited = params.get("sort") === "exploited";
  const total = query.data?.pages[0]?.total ?? 0;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <PagedList
      query={query}
      label="Advisories"
      empty={empty}
      more={more}
      toolbar={
        <Toolbar
          count={query.data ? resultCount(total) : "Advisories"}
          detail={SORT_LABELS[byExploited ? "exploited" : "published"]}
          controls={controls}
          actions={
            <Button
              title="Saves the rows shown as a CSV file"
              disabled={items.length === 0}
              onClick={() => downloadText("advisories.csv", advisoriesToCsv(items))}
            >
              <DownloadIcon />
              Export CSV
            </Button>
          }
        />
      }
    >
      <AdvisoryTableHead date={byExploited ? "exploited" : "published"} />
      {query.data?.pages.flatMap((page) =>
        page.items.map((advisory) => (
          <AdvisoryTableRow
            key={advisory.id}
            advisory={advisory}
            date={byExploited ? "exploited" : "published"}
          />
        )),
      )}
    </PagedList>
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
