import { Link, useLocation } from "@tanstack/react-router";
import { type ComponentProps, type ReactNode, type RefObject, useRef } from "react";
import { buttonClass } from "./button.tsx";
import { countText } from "./count-text.ts";

/** Rows on one page of every paged list: small, so the first page loads quickly. */
export const PAGE_SIZE = 25;

/** The URL fields that hold a page number: `page`, or a list's own such as `productsPage`. */
export const isPageField = (key: string) => key === "page" || key.endsWith("Page");

/** The page a list shows, from the URL's `field`: 1 when it is missing or not a page number. */
export function usePageNumber(field = "page"): number {
  const value = useLocation({ select: (l) => (l.search as Record<string, unknown>)[field] });
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** The URL's search with page `n` of `field`; page 1 leaves the field out. */
export const withPage =
  (field: string, n: number) =>
  (prev: Record<string, unknown>): Record<string, unknown> => ({
    ...prev,
    [field]: n > 1 ? n : undefined,
  });

/** The rows of one page of a list that is already loaded whole. */
export function pageOf<T>(items: readonly T[], page: number, size = PAGE_SIZE): readonly T[] {
  return items.slice((page - 1) * size, page * size);
}

/**
 * The page numbers to offer: the first, the last, and the two either side of the current
 * one, with null where numbers are left out.
 */
export function pageNumbers(page: number, last: number): (number | null)[] {
  const shown = [...new Set([1, page - 1, page, page + 1, last])]
    .filter((n) => n >= 1 && n <= last)
    .sort((a, b) => a - b);
  return shown.flatMap((n, i) => {
    const before = shown[i - 1];
    if (before === undefined || n === before + 1) return [n];
    // One missing number is shown itself: "…" would hide no more than the number.
    return n === before + 2 ? [before + 1, n] : [null, n];
  });
}

/**
 * Under a paged list: which rows are shown, of how many, and links to the other pages.
 * The page lives in the URL (`field`), so a page can be shared and Back returns to it.
 * Turning the page keeps the window where it is, scrolled to the list's `top` if given.
 */
export function Pagination({
  page,
  total,
  field = "page",
  size = PAGE_SIZE,
  label,
  top,
}: {
  page: number;
  total: number;
  field?: string;
  size?: number;
  /** What the rows are, for the navigation's name: "Advisories". */
  label: string;
  top?: RefObject<HTMLElement | null>;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  const from = Math.min(total, (page - 1) * size + 1);
  const to = Math.min(total, page * size);
  if (total === 0) return null;
  const go = (n: number) => ({
    to: "." as const,
    search: withPage(field, n),
    resetScroll: false,
    // Without exact, page 1 (no page field) counts as a partial match of every page.
    activeOptions: { exact: true },
    onClick: () => top?.current?.scrollIntoView({ block: "start" }),
  });
  const step = `${buttonClass()} min-w-11`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-dense text-text-secondary tabular-nums">
        {page > last
          ? `Page ${countText(page)} is past the last page.`
          : `Showing ${countText(from)}–${countText(to)} of ${countText(total)}`}
      </p>
      {last > 1 && (
        <nav aria-label={`Pages of ${label}`}>
          <ul className="flex flex-wrap items-center gap-1.5">
            <li>
              {page > 1 ? (
                <Link {...go(Math.min(page - 1, last))} rel="prev" className={step}>
                  Previous
                </Link>
              ) : (
                <span aria-disabled="true" className={step}>
                  Previous
                </span>
              )}
            </li>
            {pageNumbers(Math.min(page, last), last).map((n, i) =>
              n === null ? (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: a gap has no identity but its place.
                  key={`gap ${i}`}
                  aria-hidden="true"
                  className="hidden px-1 text-text-secondary sm:block"
                >
                  …
                </li>
              ) : (
                <li key={n} className={n === page ? "" : "hidden sm:block"}>
                  <Link
                    {...go(n)}
                    aria-label={`Page ${n}`}
                    aria-current={n === page ? "page" : undefined}
                    className={`${step} tabular-nums aria-[current=page]:border-text aria-[current=page]:bg-inverse aria-[current=page]:text-on-inverse`}
                  >
                    {countText(n)}
                  </Link>
                </li>
              ),
            )}
            <li>
              {page < last ? (
                <Link {...go(page + 1)} rel="next" className={step}>
                  Next
                </Link>
              ) : (
                <span aria-disabled="true" className={step}>
                  Next
                </span>
              )}
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}

/**
 * The router's search middleware: a change to anything but a page number (a filter, the
 * sort, the tab) is a different list, so it starts again at page 1.
 */
export function startListsAgainOnChange({
  search,
  next,
}: {
  search: Record<string, unknown>;
  next: (search: Record<string, unknown>) => Record<string, unknown>;
}): Record<string, unknown> {
  const result = next(search);
  const changed = [...new Set([...Object.keys(search), ...Object.keys(result)])].some(
    (key) => !isPageField(key) && JSON.stringify(search[key]) !== JSON.stringify(result[key]),
  );
  if (!changed) return result;
  return Object.fromEntries(
    Object.entries(result).filter(([key, value]) => !isPageField(key) || value !== search[key]),
  );
}

/** One page of a list with `Pagination` under it, which scrolls back to its top. */
export function WithPagination({
  children,
  ...paging
}: Omit<ComponentProps<typeof Pagination>, "top"> & { children: ReactNode }) {
  const top = useRef<HTMLDivElement>(null);
  return (
    <div ref={top} className="scroll-mt-24 space-y-3">
      {children}
      <Pagination {...paging} top={top} />
    </div>
  );
}

/**
 * A list that is loaded whole, shown a page at a time: `children` draws one page's rows.
 * Removing the last row of the last page shows the one before.
 */
export function PagedRows<T>({
  items,
  field = "page",
  label,
  size = PAGE_SIZE,
  children,
}: {
  items: readonly T[];
  field?: string;
  label: string;
  size?: number;
  children: (rows: readonly T[]) => ReactNode;
}) {
  const page = Math.min(usePageNumber(field), Math.max(1, Math.ceil(items.length / size)));
  return (
    <WithPagination page={page} total={items.length} field={field} size={size} label={label}>
      {children(pageOf(items, page, size))}
    </WithPagination>
  );
}
