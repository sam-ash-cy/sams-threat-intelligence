import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { isNotFound, isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { Button } from "./button.tsx";
import { SearchInput } from "./search-input.tsx";

/** The states every page shares (ADR-0058): a query result always renders one of them. */

const bar = "rounded-control bg-hairline motion-safe:animate-pulse";

/** One announced "Loading" around decorative placeholders. */
function Loading({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className={className}>
      {children}
    </div>
  );
}

const rows = (count: number) =>
  Array.from({ length: count }, (_, i) => (
    // Two lines on phones, one from `md`, like the real rows.
    // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
    <div key={i} className="h-16 border-hairline border-b bg-surface pt-3.5 md:h-10">
      <div className={`mx-3 h-3 w-2/3 ${bar}`} />
    </div>
  ));

/** Skeleton rows at the real row height, so nothing jumps when data arrives (ADR-0016). */
export function SkeletonRows({ count = 8 }: { count?: number }) {
  return <Loading>{rows(count)}</Loading>;
}

/** A detail page on its way: its heading, then rows. */
export function SkeletonPage({ count = 4 }: { count?: number }) {
  return (
    <Loading className="space-y-4">
      <div className={`h-4 w-40 ${bar}`} />
      <div className={`h-8 w-2/3 ${bar}`} />
      <div>{rows(count)}</div>
    </Loading>
  );
}

/** A grid of cards on its way; `className` is the grid's columns. */
export function SkeletonCards({ count, className }: { count: number; className: string }) {
  return (
    <Loading className={`grid gap-3 ${className}`}>
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
        <div key={i} className="h-24 rounded-control border border-hairline bg-surface p-4">
          <div className={`h-3 w-2/3 ${bar}`} />
        </div>
      ))}
    </Loading>
  );
}

/** Says why there is nothing, and what is watching (ADR-0016). */
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-control border border-hairline border-dashed p-6 text-center text-text-secondary">
      {children}
    </p>
  );
}

/**
 * A failed request: say so plainly and offer a retry. Never the error's
 * internals; a 429 says when to try again instead of "could not load".
 */
export function ErrorState({
  what,
  error,
  onRetry,
  retrying = false,
}: {
  what: string;
  error?: unknown;
  onRetry?: () => void;
  /** For a retry that keeps the error on screen while it runs. */
  retrying?: boolean;
}) {
  return (
    <div role="alert" className="rounded-control border border-border p-6 text-center">
      <p>{isRateLimited(error) ? rateLimitedMessage(error) : `Could not load ${what}.`}</p>
      {onRetry && (
        <Button className="mt-2" loading={retrying} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

function Notice({
  children,
  action = "Try again",
  onRetry,
}: {
  children: ReactNode;
  /** The button's text, when "Try again" would be ambiguous beside a section's own. */
  action?: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border p-3"
    >
      <p>{children}</p>
      <Button onClick={onRetry}>{action}</Button>
    </div>
  );
}

/**
 * Some of a page's requests failed: names what is missing. Says nothing when
 * all or none failed, as then the page is not partial.
 */
export function PartialNotice({
  parts,
}: {
  parts: readonly { name: string; failed: boolean; loaded: boolean; retry: () => unknown }[];
}) {
  const missing = parts.filter((p) => p.failed);
  if (missing.length === 0 || !parts.some((p) => p.loaded)) return null;
  return (
    <Notice
      action="Retry what failed"
      onRetry={() => {
        for (const part of missing) void part.retry();
      }}
    >
      Some of this page did not load: {missing.map((p) => p.name).join(", ")}.
    </Notice>
  );
}

/** A refresh failed: the last good data stays on the page (ADR-0016). */
export function OutdatedNotice({ what, onRetry }: { what: string; onRetry: () => unknown }) {
  return (
    <Notice onRetry={() => void onRetry()}>
      Could not refresh {what}. Showing what loaded earlier.
    </Notice>
  );
}

/**
 * One query's loading, not found, error and outdated states around its data.
 * Pass `notFound` for a thing asked for by slug or ID.
 */
export function QueryState<T>({
  query,
  what,
  loading = <SkeletonRows />,
  notFound,
  children,
}: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown };
  what: string;
  loading?: ReactNode;
  notFound?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const { data, error } = query;
  if (notFound !== undefined && isNotFound(error)) return notFound;
  if (data === undefined) {
    return error ? (
      <ErrorState what={what} error={error} onRetry={() => void query.refetch()} />
    ) : (
      loading
    );
  }
  return (
    <>
      {error ? <OutdatedNotice what={what} onRetry={query.refetch} /> : null}
      {children(data)}
    </>
  );
}

/** An unknown address, slug or ID: a way on, by search or Categories. */
export function NotFoundState({ what }: { what: string }) {
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-md space-y-3 py-12 text-center">
      <h1 className="font-semibold text-title">Not found</h1>
      <p className="text-text-secondary">There is no such {what}.</p>
      <search>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
            if (q) void navigate({ to: "/", search: { q: q.slice(0, 200) } });
          }}
        >
          <SearchInput name="q" aria-label="Search Advisories" className="min-w-0 flex-1" />
          <Button type="submit">Search</Button>
        </form>
      </search>
      <p className="flex justify-center gap-4">
        <Link to="/categories" className="inline-flex min-h-target items-center text-accent">
          Browse Categories
        </Link>
        <Link to="/" className="inline-flex min-h-target items-center text-accent">
          Back to Latest
        </Link>
      </p>
    </div>
  );
}
