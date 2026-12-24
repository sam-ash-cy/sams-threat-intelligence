import type { CategoryListResponse } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { useCategories } from "../api/api-queries.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";
import { shownProductCount } from "../pages/describe-category-fill.ts";
import { IconButton } from "./icon-button.tsx";
import { ErrorState } from "./page-states.tsx";

type CategoryItem = CategoryListResponse["items"][number];

const linkClass =
  "flex min-h-control flex-1 items-center justify-between gap-2 rounded-control px-2 hover:bg-hairline";

/**
 * The Category tree of the header menu and the phone drawer (ADR-0057): a filter
 * box over the top level (ADR-0040), each entry opening to its children. Only
 * two levels, so it never shows hundreds of links at once.
 */
export function CategoryMenuList({ onNavigate }: { onNavigate: () => void }) {
  const [filter, setFilter] = useState("");
  const [opened, setOpened] = useState<readonly string[]>([]);
  const categories = useCategories();
  const listId = useId();
  const needle = filter.trim().toLowerCase();
  const matches = (c: CategoryItem) => c.name.toLowerCase().includes(needle);
  const items = categories.data?.items ?? [];
  const childrenOf = (slug: string) =>
    items
      .flatMap((c) => {
        const parent = c.parents.find((p) => p.slug === slug);
        return parent ? [{ c, position: parent.position }] : [];
      })
      .sort((a, b) => a.position - b.position)
      .map((entry) => entry.c);
  const shown = topLevelCategories(items).flatMap((category) => {
    const children = childrenOf(category.slug);
    const hits = needle === "" ? [] : children.filter(matches);
    // A filter hit on a child holds its parent open.
    const held = hits.length > 0;
    if (matches(category)) {
      return [{ category, children, held, open: held || opened.includes(category.slug) }];
    }
    return held ? [{ category, children: hits, held, open: true }] : [];
  });
  const link = (c: CategoryItem) => (
    <Link
      to="/categories/$slug"
      params={{ slug: c.slug }}
      onClick={onNavigate}
      className={linkClass}
    >
      <span>{c.name}</span>
      {c.kind === "products" && shownProductCount(c) > 0 && (
        <span className="text-text-secondary tabular-nums">{shownProductCount(c)}</span>
      )}
    </Link>
  );

  return (
    <div>
      <input
        type="search"
        aria-label="Filter Categories"
        placeholder="Filter…"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        className="mb-2 min-h-control w-full rounded-control border border-border bg-page px-2"
      />
      {categories.isPending && <p className="px-2 text-text-secondary">Loading…</p>}
      {categories.isError && !categories.data && (
        <ErrorState
          what="Categories"
          error={categories.error}
          onRetry={() => void categories.refetch()}
        />
      )}
      <ul>
        {shown.map(({ category, children, held, open }) => (
          <li key={category.slug}>
            <div className="flex items-center gap-1">
              {link(category)}
              {children.length > 0 && (
                <IconButton
                  label={`${category.name} subcategories`}
                  aria-expanded={open}
                  aria-controls={open ? `${listId}-${category.slug}` : undefined}
                  disabled={held}
                  onClick={() =>
                    setOpened(
                      open ? opened.filter((s) => s !== category.slug) : [...opened, category.slug],
                    )
                  }
                >
                  {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </IconButton>
              )}
            </div>
            {open && (
              <ul id={`${listId}-${category.slug}`} className="ml-4">
                {children.map((child) => (
                  <li key={child.slug} className="flex">
                    {link(child)}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <Link
        to="/categories"
        onClick={onNavigate}
        className="mt-1 block border-hairline border-t px-2 pt-2 text-accent"
      >
        All Categories
      </Link>
    </div>
  );
}
