import type { CategoryListResponse } from "@sti/core";
import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useCategories } from "../api/api-queries.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";
import { buttonClass } from "../ui/button.tsx";
import { CategoryCard } from "../ui/category-card.tsx";
import { countText } from "../ui/count-text.ts";
import { hasEveryWord } from "../ui/filter-by-name.ts";
import { HeroArt } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { ListSearchBox } from "../ui/list-search-box.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonCards } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { CategoryIcon } from "./category-icon.tsx";

const route = getRouteApi("/categories");
const GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4";

type CategoryItem = CategoryListResponse["items"][number];

const childrenOf = (items: readonly CategoryItem[], slug: string) =>
  items
    .flatMap((c) => c.parents.filter((p) => p.slug === slug).map((p) => ({ ...c, at: p.position })))
    .sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));

/**
 * `/categories`: each section in the taxonomy file's order, with the Categories in it
 * as tiles. A search narrows it to the Categories whose name or description matches.
 */
export function CategoriesPage() {
  usePageTitle(FIXED_PAGE_TITLES["/categories"]);
  const { q = "" } = route.useSearch();
  const categories = useCategories();
  const items = categories.data?.items;
  return (
    <>
      <PageHero
        eyebrow="Catalogue"
        title="Categories"
        description="Products grouped by what they do, and advisories grouped by kind of weakness."
        actions={
          <Link to="/ecosystems" className={buttonClass("on-dark", "large")}>
            Package ecosystems
          </Link>
        }
        stats={[
          {
            label: "Sections",
            value: countText(items && topLevelCategories(items).length),
          },
          {
            label: "Categories",
            value: countText(items?.length),
          },
        ]}
        art={<HeroArt glyph="grid" />}
      >
        <ListSearchBox label="Find a category" className="w-full max-w-md" />
      </PageHero>
      <QueryState
        query={categories}
        what="Categories"
        loading={<SkeletonCards count={8} className={GRID} />}
      >
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No categories yet.</EmptyState>
          ) : q.trim() !== "" ? (
            <Matches items={items} q={q.trim()} />
          ) : (
            <div className="space-y-8">
              {topLevelCategories(items).map((s) => (
                <Section key={s.slug} section={s} items={items} />
              ))}
            </div>
          )
        }
      </QueryState>
    </>
  );
}

function Section({ section: s, items }: { section: CategoryItem; items: readonly CategoryItem[] }) {
  const children = childrenOf(items, s.slug);
  const headingId = `section-${s.slug}`;
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="flex items-center gap-2 font-semibold text-heading">
          <CategoryIcon name={s.icon} />
          {s.name}
        </h2>
        {children.length > 0 && (
          <Link to="/categories/$slug" params={{ slug: s.slug }} className={linkClass("action")}>
            Open {s.name}
          </Link>
        )}
      </div>
      {s.description !== null && <p className="max-w-prose text-text-secondary">{s.description}</p>}
      <ul aria-label={s.name} className={GRID}>
        {children.length > 0 ? (
          children.map((c) => (
            <CategoryCard key={c.slug} category={c} childCount={childrenOf(items, c.slug).length} />
          ))
        ) : (
          <CategoryCard category={s} />
        )}
      </ul>
    </section>
  );
}

function Matches({ items, q }: { items: readonly CategoryItem[]; q: string }) {
  const found = items.filter((c) => hasEveryWord(q, c.name, c.description));
  if (found.length === 0)
    return <EmptyState>No category matches “{q}”. Try a shorter word.</EmptyState>;
  return (
    <section aria-label="Matching categories" className="space-y-3">
      <p role="status" className="text-text-secondary">
        {found.length} {found.length === 1 ? "category matches" : "categories match"} “{q}”.
      </p>
      <ul className={GRID}>
        {found.map((c) => (
          <CategoryCard key={c.slug} category={c} childCount={childrenOf(items, c.slug).length} />
        ))}
      </ul>
    </section>
  );
}
