import type { ReactNode } from "react";
import { useAdvisoryList, useBulletinList } from "../api/api-queries.ts";
import { AdvisoryRow } from "./advisory-row.tsx";
import { BulletinRow } from "./bulletin-row.tsx";
import { useJkRowKeys } from "./move-through-rows.ts";
import { EmptyState, ErrorState, SkeletonRows } from "./page-states.tsx";

type ListQuery = ReturnType<typeof useAdvisoryList> | ReturnType<typeof useBulletinList>;

function PagedList({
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
  useJkRowKeys();
  if (query.isPending) return <SkeletonRows />;
  if (query.isError && !query.data) return <ErrorState what={label} onRetry={() => query.refetch()} />;
  if (query.data?.pages[0]?.items.length === 0) return <EmptyState>{empty}</EmptyState>;
  return (
    <section aria-label={label}>
      <div className="overflow-hidden rounded-[6px] border border-hairline">{children}</div>
      {query.hasNextPage && (
        <button
          type="button"
          onClick={() => query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
          className="mt-3 min-h-8 w-full rounded-[6px] border border-border bg-surface"
        >
          {query.isFetchingNextPage ? "Loading…" : "Show more"}
        </button>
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

/** Bulletins, newest first, paged by cursor. */
export function BulletinList({ params, empty }: { params: URLSearchParams; empty: ReactNode }) {
  const query = useBulletinList(params);
  return (
    <PagedList query={query} label="Bulletins" empty={empty}>
      {query.data?.pages.flatMap((page) =>
        page.items.map((bulletin) => (
          <BulletinRow key={`${bulletin.source.id} ${bulletin.url} ${bulletin.title}`} bulletin={bulletin} />
        )),
      )}
    </PagedList>
  );
}
