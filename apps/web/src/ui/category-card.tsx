import type { CategoryListResponse } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { CategoryIcon } from "../pages/category-icon.tsx";
import { CATEGORY_KIND_LABELS, describeCategoryCount } from "../pages/describe-category-fill.ts";
import { Badge } from "./badge.tsx";
import { Card } from "./card.tsx";

type CategoryItem = CategoryListResponse["items"][number];

/**
 * A Category on `/categories` (ADR-0059): its kind, description and real count,
 * linked, then its children.
 */
export function CategoryCard({
  category: c,
  subcategories,
}: {
  category: CategoryItem;
  subcategories: readonly CategoryItem[];
}) {
  const counted = describeCategoryCount(c, subcategories.length);
  return (
    <Card as="li" className="space-y-2">
      <Link to="/categories/$slug" params={{ slug: c.slug }} className="group block space-y-1">
        <h2 className="flex items-center gap-2 font-medium group-hover:underline">
          <CategoryIcon name={c.icon} />
          {c.name}
        </h2>
        <p>
          <Badge variant="muted">{CATEGORY_KIND_LABELS[c.kind]}</Badge>
        </p>
        {c.description !== null && <p className="text-body">{c.description}</p>}
        {counted !== null && <p className="text-text-secondary tabular-nums">{counted}</p>}
      </Link>
      {subcategories.length > 0 && (
        <ul aria-label={`In ${c.name}`} className="space-y-1 text-body">
          {subcategories.map((child) => (
            <li key={child.slug}>
              <Link
                to="/categories/$slug"
                params={{ slug: child.slug }}
                className="inline-flex min-h-target items-center hover:underline"
              >
                {child.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
