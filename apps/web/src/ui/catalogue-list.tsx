import type { ProductListResponse } from "@sti/core";
import type { ReactNode } from "react";
import { countText } from "./count-text.ts";
import { DirectoryPanel, type DirectoryView, NoNameMatch } from "./directory-panel.tsx";
import { filterEntries, letterOf, lettersIn } from "./filter-by-name.ts";
import { PagedRows } from "./pagination.tsx";
import { totalOf } from "./severity-counts.tsx";

/** What the Products and the Vendors of the Catalog have in common. */
interface CatalogueEntry {
  name: string;
  detail?: string | null;
  advisories: ProductListResponse["items"][number]["advisories"];
}

/** The entries the panel and the name filter keep, in the chosen order. */
export function shownEntries<T extends CatalogueEntry>(
  items: readonly T[],
  q: string,
  view: DirectoryView,
): T[] {
  const kept = filterEntries(items, q).filter(
    (e) =>
      (view.letter === undefined || letterOf(e.name) === view.letter) &&
      (!view.exploited || e.advisories.exploited > 0),
  );
  if (view.order === "advisories")
    kept.sort((a, b) => totalOf(b.advisories.bySeverity) - totalOf(a.advisories.bySeverity));
  return kept;
}

/**
 * The Catalog's Products or Vendors beside their filter panel, a page at a time, with how
 * many are shown. `children` draws one page's rows.
 */
export function CatalogueList<T extends CatalogueEntry>({
  noun,
  label,
  items,
  q,
  view,
  onChange,
  size,
  children,
}: {
  noun: "product" | "vendor";
  /** The list's name: "Products". */
  label: string;
  items: readonly T[];
  q: string;
  view: DirectoryView;
  onChange: (next: DirectoryView) => void;
  /** Entries on one page, when not the usual number. */
  size?: number;
  children: (rows: readonly T[]) => ReactNode;
}) {
  const shown = shownEntries(items, q, view);
  const total = `${countText(items.length)} ${noun}s`;
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
      <DirectoryPanel
        view={view}
        letters={lettersIn(items.map((e) => e.name))}
        onChange={onChange}
      />
      <section aria-label={label} className="min-w-0 flex-1 space-y-3">
        <p role="status" className="text-dense text-text-secondary">
          {shown.length === items.length ? total : `${countText(shown.length)} of ${total}`}
        </p>
        {shown.length === 0 ? (
          <NoNameMatch noun={noun} q={q} />
        ) : (
          <PagedRows items={shown} label={label} {...(size && { size })}>
            {children}
          </PagedRows>
        )}
      </section>
    </div>
  );
}
