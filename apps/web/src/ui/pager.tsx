import { Button } from "./button.tsx";

/**
 * Under a list paged by cursor: how many rows are shown, of how many, and a button that adds
 * the next page below them. A cursor cannot step back, so there is no Previous.
 */
export function Pager({
  shown,
  total,
  hasMore,
  loading,
  onMore,
}: {
  shown: number;
  total?: number | undefined;
  hasMore: boolean;
  loading: boolean;
  onMore: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-dense text-text-secondary tabular-nums">
        Showing 1–{shown.toLocaleString("en")}
        {total !== undefined && ` of ${total.toLocaleString("en")}`}
      </p>
      {hasMore && (
        <Button loading={loading} onClick={onMore}>
          {loading ? "Loading…" : "Show more"}
        </Button>
      )}
    </div>
  );
}
