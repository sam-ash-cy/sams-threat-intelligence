import type { ReactNode } from "react";
import { useAdvisoryList, useBulletinList, type useProductFixes } from "../api/api-queries.ts";
import { AdvisoryRow } from "./advisory-row.tsx";
import { BulletinRow } from "./bulletin-row.tsx";
import { Button } from "./button.tsx";
import { EmptyState, ErrorState, OutdatedNotice, SkeletonRows } from "./page-states.tsx";

type ListQuery =
  | ReturnType<typeof useAdvisoryList>
  | ReturnType<typeof useBulletinList>
  | ReturnType<typeof useProductFixes>;

/** A list paged by cursor, with loading, empty, error and "Show more" states (ADR-0058). */
export function PagedList({
  query,
  label,
  empty,
  children,
}: {
  query: ListQuery;
  label: string;
  empty: ReactNode;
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
      {query.isFetchNextPageError ? (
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

/** Advisories, newest first, paged by cursor, with loading, empty and error states. */
export function AdvisoryList({ params, empty }: { params: URLSearchParams; empty: ReactNode }) {
  const query = useAdvisoryList(params);
  return (
    <PagedList query={query} label="Advisories" empty={empty}>
      {query.data?.pages.flatMap((page) =>
        page.items.map((advisory) => <AdvisoryRow key={advisory.id} advisory={advisory} />),
      )}
    </PagedList>
  );
}

/** Bulletins (shown as News), newest first, paged by cursor. */
export function BulletinList({ params, empty }: { params: URLSearchParams; empty: ReactNode }) {
  const query = useBulletinList(params);
  return (
    <PagedList query={query} label="News" empty={empty}>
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
