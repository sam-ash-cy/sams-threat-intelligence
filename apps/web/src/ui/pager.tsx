import { Button } from "./button.tsx";

/**
 * Under a list paged by cursor: which rows are shown, of how many, and either Show more
 * (adds the next page below) or, with `onPrevious`, Previous and Next (one page at a time;
 * pages already read are kept, so Previous needs no request).
 */
export function Pager({
  from = 1,
  shown,
  total,
  hasMore,
  loading,
  onMore,
  onPrevious,
}: {
  /** The first row shown, counted from 1. */
  from?: number;
  /** The last row shown. */
  shown: number;
  total?: number | undefined;
  hasMore: boolean;
  loading: boolean;
  onMore: () => void;
  /** Turns the pager into Previous and Next; undefined on the first page shows Previous disabled. */
  onPrevious?: (() => void) | null;
}) {
  const stepped = onPrevious !== undefined;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-dense text-text-secondary tabular-nums">
        Showing {from.toLocaleString("en")}–{shown.toLocaleString("en")}
        {total !== undefined && ` of ${total.toLocaleString("en")}`}
      </p>
      <div className="flex flex-wrap gap-2">
        {stepped && (hasMore || onPrevious) && (
          <Button disabled={!onPrevious} onClick={() => onPrevious?.()}>
            Previous
          </Button>
        )}
        {hasMore && (
          <Button loading={loading} onClick={onMore}>
            {loading ? "Loading…" : stepped ? "Next" : "Show more"}
          </Button>
        )}
      </div>
    </div>
  );
}
