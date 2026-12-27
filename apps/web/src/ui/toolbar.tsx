import type { ReactNode } from "react";

/**
 * The line over a list: its count in large type, what it is sorted by, then the page's
 * controls (active filters, sort) and its actions (Export CSV) on the right.
 */
export function Toolbar({
  count,
  detail,
  controls,
  actions,
}: {
  count: ReactNode;
  detail?: ReactNode;
  controls?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div aria-live="polite" className="min-w-0">
        {/* Not a heading: the list sits under its page's or section's own. */}
        <p className="font-bold text-[20px] leading-tight">{count}</p>
        {detail && <p className="text-dense text-text-secondary">{detail}</p>}
      </div>
      {controls && (
        <div className="flex min-w-56 flex-1 flex-wrap items-center gap-2">{controls}</div>
      )}
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
