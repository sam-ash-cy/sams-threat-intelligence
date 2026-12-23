import type { ReactNode } from "react";
import { isRateLimited, rateLimitedMessage } from "../api/read-api.ts";

/** Skeleton rows at the real row height, so nothing jumps when data arrives (ADR-0016). */
export function SkeletonRows({ count = 8 }: { count?: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
        <div key={i} className="h-10 border-hairline border-b bg-surface">
          <div className="mx-3 mt-3.5 h-3 w-2/3 rounded-control bg-hairline motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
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
 * internals; a 429 gets a calm "slow down" instead of "could not load".
 */
export function ErrorState({
  what,
  error,
  onRetry,
}: {
  what: string;
  error?: unknown;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="rounded-control border border-border p-6 text-center">
      <p>{isRateLimited(error) ? rateLimitedMessage(error) : `Could not load ${what}.`}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 min-h-target rounded-control border border-border px-3"
        >
          Try again
        </button>
      )}
    </div>
  );
}
