import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { useCategories } from "../api/api-queries.ts";
import { isRateLimited, RATE_LIMITED_MESSAGE } from "../api/read-api.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";

/**
 * "Categories ▾": the top-level Categories (ADR-0040) with their Product counts, and a filter box at the
 * top (ADR-0016). A Popover rather than a menu, so typing in the box stays text.
 */
export function CategoriesMenu() {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const categories = useCategories();
  const needle = filter.trim().toLowerCase();
  const shown = topLevelCategories(categories.data?.items ?? []).filter((c) =>
    c.name.toLowerCase().includes(needle),
  );

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="flex min-h-control items-center gap-1 rounded-control px-2 hover:bg-hairline">
        Categories <ChevronDown size={16} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-(--z-menu) w-72 rounded-control border border-border bg-surface p-2 shadow-lg"
        >
          <input
            type="search"
            aria-label="Filter Categories"
            placeholder="Filter…"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="mb-2 min-h-control w-full rounded-control border border-border bg-page px-2"
          />
          {categories.isPending && <p className="px-2 text-text-secondary">Loading…</p>}
          {categories.isError && (
            <p className="px-2 text-text-secondary">
              {isRateLimited(categories.error)
                ? RATE_LIMITED_MESSAGE
                : "Could not load Categories."}
            </p>
          )}
          <ul className="max-h-80 overflow-y-auto">
            {shown.map((c) => (
              <li key={c.slug}>
                <Link
                  to="/categories/$slug"
                  params={{ slug: c.slug }}
                  onClick={() => setOpen(false)}
                  className="flex min-h-control items-center justify-between rounded-control px-2 hover:bg-hairline"
                >
                  <span>{c.name}</span>
                  {c.kind === "products" && (
                    <span className="text-text-secondary tabular-nums">{c.productCount}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            to="/categories"
            onClick={() => setOpen(false)}
            className="mt-1 block border-hairline border-t px-2 pt-2 text-accent"
          >
            All Categories
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
