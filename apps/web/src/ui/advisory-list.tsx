import type { ReactNode } from "react";
import { useAdvisoryList, useBulletinList, type useProductFixes } from "../api/api-queries.ts";
import { SORT_LABELS } from "../filters/advisory-filters.ts";
import { AdvisoryRow } from "./advisory-row.tsx";
import { BulletinRow } from "./bulletin-row.tsx";
import { Button } from "./button.tsx";
import { EmptyState, ErrorState, OutdatedNotice, SkeletonRows } from "./page-states.tsx";

type ListQuery =
  | ReturnType<typeof useAdvisoryList>
  | ReturnType<typeof useBulletinList>
  | ReturnType<typeof useProductFixes>;

/**
 * A list paged by cursor, with loading, empty, error and "Show more" states
 * (ADR-0058). `more` replaces "Show more", for a short list that links to its
 * full one.
 */
export function PagedList({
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
  if (query.data.pages[0]?.items.length === 0)
    return (
      <>
        {outdated}
        <EmptyState>{empty}</EmptyState>
      </>
    );
  return (
    <section aria-label={label} className="space-y-3">
      {outdated}
      {/* A container, so a row lays out by the list's width, not the window's (a narrow aside). */}
      <div className="@container overflow-hidden rounded-control border border-hairline">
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
        query.hasNextPage && (
          <Button
            className="w-full bg-surface"
            loading={query.isFetchingNextPage}
            onClick={() => query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? "Loading…" : "Show more"}
          </Button>
        )
      )}
    </section>
  );
}

/**
 * Advisories in the query's sort, paged by cursor, with loading, empty and
 * error states, and the result count with the sort above them.
 */
export function AdvisoryList({
  params,
  empty,
  more,
}: {
  params: URLSearchParams;
  empty: ReactNode;
  more?: ReactNode;
}) {
  const query = useAdvisoryList(params);
  const byExploited = params.get("sort") === "exploited";
  const total = query.data?.pages[0]?.total;
  return (
    <>
      {total !== undefined && total > 0 && (
        <p aria-live="polite" className="text-dense text-text-secondary">
          {resultCount(total)}, {lowerFirst(SORT_LABELS[byExploited ? "exploited" : "published"])}
        </p>
      )}
      <PagedList query={query} label="Advisories" empty={empty} more={more}>
        {query.data?.pages.flatMap((page) =>
          page.items.map((advisory) => (
            <AdvisoryRow
              key={advisory.id}
              advisory={advisory}
              date={byExploited ? "exploited" : "published"}
            />
          )),
        )}
      </PagedList>
    </>
  );
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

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
