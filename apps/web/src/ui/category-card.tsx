import type { CategoryListResponse } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { CategoryIcon } from "../pages/category-icon.tsx";
import { CATEGORY_KIND_LABELS, describeCategoryCount } from "../pages/describe-category-fill.ts";
import { Badge } from "./badge.tsx";
import { cardClass } from "./card.tsx";

type CategoryItem = CategoryListResponse["items"][number];

/** A Category on `/categories` as one linked tile: its kind, description and real count. */
export function CategoryCard({
  category: c,
  childCount = 0,
}: {
  category: CategoryItem;
  /** How many Categories sit under it, counted when it holds nothing of its own. */
  childCount?: number;
}) {
  const counted = describeCategoryCount(c, childCount);
  return (
    <li>
      <Link
        to="/categories/$slug"
        params={{ slug: c.slug }}
        className={`${cardClass("interactive")} flex h-full flex-col gap-1.5`}
      >
        <span className="flex items-center gap-2 font-semibold text-accent">
          <CategoryIcon name={c.icon} />
          {c.name}
        </span>
        <span className="text-dense">
          <Badge variant="muted">{CATEGORY_KIND_LABELS[c.kind]}</Badge>
        </span>
        {c.description !== null && (
          <span className="line-clamp-3 text-body text-text-primary">{c.description}</span>
        )}
        {counted !== null && (
          <span className="mt-auto text-dense text-text-secondary tabular-nums">{counted}</span>
        )}
      </Link>
    </li>
  );
}
