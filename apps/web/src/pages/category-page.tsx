import type { CategoryPageResponse } from "@sti/core";
import { getRouteApi, Link, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  MAX_PRODUCTS_PER_REQUEST,
  useAdvisoryList,
  useCategory,
  useProductList,
} from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { followAll, unfollow, useFollowed } from "../following/following-store.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Button } from "../ui/button.tsx";
import { Card, cardClass } from "../ui/card.tsx";
import { CategoryLinks } from "../ui/category-links.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { FilteredAdvisoryList, FilteredFixFirstList } from "../ui/filtered-advisory-list.tsx";
import { HeroArt, PlusIcon } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState, SkeletonPage } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { LongOptionList } from "../ui/show-more.tsx";
import { showToast } from "../ui/toast.tsx";
import {
  CATEGORY_KIND_LABELS,
  describeCategoryFill,
  isOnlyAGroup,
  soleProductOf,
} from "./describe-category-fill.ts";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/categories/$slug");

/**
 * `/categories/:slug`: what the Category is and how it is filled, then by kind:
 * a products Category shows its Products as toggle buttons (one click
 * filters the list to it) and everything for those Products; an
 * advisory-filter Category lists the Advisories its filter passes. A Category
 * with feeds of its own shows their news. Links, child and related
 * Categories follow, for any kind.
 */
export function CategoryPage() {
  const { slug } = route.useParams();
  const category = useCategory(slug);
  const c = category.data;
  // The Admin's SEO title is the whole title, as on the server.
  usePageTitle(c && (c.seoTitle ?? c.name), c?.seoTitle != null);

  return (
    <QueryState
      query={category}
      what="this Category"
      loading={<SkeletonPage />}
      notFound={<NotFoundPage what="Category" />}
    >
      {(c) => {
        const sole = soleProductOf(c);
        // Replace, so Back skips a page that would only bounce the reader on again.
        return sole ? (
          <Navigate to="/products/$slug" params={{ slug: sole }} replace />
        ) : (
          <CategoryDetails category={c} />
        );
      }}
    </QueryState>
  );
}

/** A Category that lists Advisories counts them in its hero; a group or directory does not. */
function CategoryHero({ category: c }: { category: CategoryPageResponse }) {
  const counted = !isOnlyAGroup(c) && (c.kind !== "directory" || c.products.length > 0);
  return counted ? <CountedHero category={c} /> : <CategoryHeroWith category={c} stats={[]} />;
}

function CountedHero({ category: c }: { category: CategoryPageResponse }) {
  const count = (filter: Record<string, string>) =>
    new URLSearchParams({ category: c.slug, limit: "1", ...filter });
  // The list's total and severity counts are the Category's own counts.
  const all = useAdvisoryList(count({})).data;
  const exploited = useAdvisoryList(count({ exploited: "true" })).data;
  const shown = (n: number | undefined) => (n === undefined ? "–" : n.toLocaleString("en"));
  const here = { to: "/categories/$slug", params: { slug: c.slug } } as const;
  return (
    <CategoryHeroWith
      category={c}
      stats={[
        ...(c.kind === "advisory-filter"
          ? []
          : [{ label: "Products", value: c.products.length.toLocaleString("en") }]),
        { label: "Advisories", value: shown(all?.total) },
        {
          label: "Exploited",
          value: shown(exploited?.total),
          detail: "in CISA KEV",
          tone: "red",
          link: { ...here, search: { tab: "advisories", exploited: true } },
        },
        {
          label: "Critical",
          value: shown(all?.bySeverity.critical),
          tone: "red",
          link: { ...here, search: { tab: "advisories", severity: "critical" } },
        },
      ]}
    />
  );
}

function CategoryHeroWith({
  category: c,
  stats,
}: {
  category: CategoryPageResponse;
  stats: readonly HeroStat[];
}) {
  const [parent] = c.parents;
  return (
    <PageHero
      crumbs={[
        { label: "Categories", link: { to: "/categories" } },
        parent !== undefined && {
          label: parent.name,
          link: { to: "/categories/$slug", params: { slug: parent.slug } },
        },
        { label: c.name },
      ]}
      eyebrow={
        <>
          <span>Category</span>
          <span>{CATEGORY_KIND_LABELS[c.kind]}</span>
        </>
      }
      title={c.name}
      description={
        <div className="space-y-2">
          {/* shortcut: plain text; render Markdown-style links in descriptions when a Category needs them. */}
          {c.description !== null && <p>{c.description}</p>}
          <p className="text-body">{describeCategoryFill(c)}</p>
        </div>
      }
      actions={
        c.kind === "products" && c.products.length > 0 ? <FollowAllButton category={c} /> : null
      }
      stats={stats}
      art={<HeroArt glyph="grid" />}
    />
  );
}

/** Follows every Product in the Category at once, or unfollows them when all are followed. */
function FollowAllButton({ category: c }: { category: CategoryPageResponse }) {
  const followed = useFollowed().products;
  const [problem, setProblem] = useState<string | null>(null);
  const slugs = c.products.map((p) => p.slug);
  const missing = slugs.filter((s) => !followed.includes(s));
  const toggle = () => {
    try {
      if (missing.length === 0) for (const s of slugs) unfollow("products", s);
      else followAll("products", missing);
      setProblem(null);
      showToast(
        missing.length === 0
          ? `Unfollowed the ${slugs.length.toLocaleString("en")} products in ${c.name}.`
          : `Following the ${slugs.length.toLocaleString("en")} products in ${c.name}.`,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not save your Following list.";
      setProblem(message);
      showToast(message, "error");
    }
  };
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant="on-dark" size="large" pressed={missing.length === 0} onClick={toggle}>
        <PlusIcon />
        {missing.length === 0
          ? `Following all ${slugs.length}`
          : `Follow all ${slugs.length.toLocaleString("en")}`}
      </Button>
      {problem && (
        <span role="status" className="text-dense text-on-navy">
          {problem}
        </span>
      )}
    </span>
  );
}

function CategoryDetails({ category: c }: { category: CategoryPageResponse }) {
  const links = c.links.length > 0 && (
    <PageSection title="Official links">
      <Card>
        <ul className="space-y-1">
          {c.links.map((link) => (
            <li key={link.url}>
              <ExternalLink href={link.url}>{link.label}</ExternalLink>
            </li>
          ))}
        </ul>
      </Card>
    </PageSection>
  );
  return (
    <>
      <CategoryHero category={c} />
      <div className="space-y-6">
        {/* A directory is its text and links first; its related Products follow. */}
        {c.kind === "directory" && links}
        {c.children.length > 0 && (
          <PageSection title={`In ${c.name}`}>
            <ul
              aria-label={`In ${c.name}`}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              {c.children.map((child) => (
                <li key={child.slug}>
                  <Link
                    to="/categories/$slug"
                    params={{ slug: child.slug }}
                    className={`${cardClass("interactive")} flex h-full flex-col gap-1`}
                  >
                    <span className="font-semibold text-accent">{child.name}</span>
                    <span className="text-dense text-text-secondary">
                      {CATEGORY_KIND_LABELS[child.kind]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </PageSection>
        )}
        {!isOnlyAGroup(c) && <CategoryMainList category={c} />}
        {/* A products Category's News tab already holds its feeds' news. */}
        {c.kind !== "products" && c.feeds.length > 0 && (
          <PageSection title="News">
            <BulletinList
              params={new URLSearchParams({ category: c.slug })}
              empty={`No news in ${c.name} yet.`}
              pageField="newsPage"
            />
          </PageSection>
        )}
        {c.kind !== "directory" && links}
        {c.related.length > 0 && (
          <PageSection title="Related">
            <CategoryLinks label="Related" categories={c.related} />
          </PageSection>
        )}
      </div>
    </>
  );
}

/** What comes first, by kind. */
function CategoryMainList({ category: c }: { category: CategoryPageResponse }) {
  if (c.kind === "advisory-filter" && c.filterRule !== null) {
    return <AdvisoriesOfFilter slug={c.slug} name={c.name} />;
  }
  if (c.kind !== "products" && c.products.length === 0) return null;
  return <ProductsOfCategory slug={c.slug} name={c.name} products={c.products} />;
}

/**
 * An advisory-filter Category's Advisories, newest first, with the shared
 * filters on top, and Fix this first over them.
 */
function AdvisoriesOfFilter({ slug, name }: { slug: string; name: string }) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <PageTabs
      tabs={[
        { id: "advisories", label: "Advisories" },
        { id: "fix-first", label: "Fix this first" },
      ]}
      current={tab}
    >
      {tab === "fix-first" ? (
        <FilteredFixFirstList
          filters={filters}
          onChange={(next) => navigate({ search: { ...next, tab } })}
          scope={new URLSearchParams({ category: slug })}
          empty={`No Advisories in ${name} affect a Product in the Catalog yet.`}
        />
      ) : (
        <FilteredAdvisoryList
          filters={filters}
          showCategory={false}
          onChange={(next) => navigate({ search: { ...next, tab } })}
          params={advisoryListParams({ ...filters, category: slug })}
          empty={`No Advisories in ${name} match these filters.`}
        />
      )}
    </PageTabs>
  );
}

/** A products Category's Products as toggle buttons, then their Advisories, Fix this first and Bulletins in tabs. */
function ProductsOfCategory({
  slug,
  name,
  products,
}: {
  slug: string;
  name: string;
  products: readonly { slug: string; name: string }[];
}) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const scoped = { ...filters, category: slug };
  // A pressed chip narrows every tab to that Product.
  // Each Product's Advisories, so a long row of buttons keeps the busiest ones shown.
  const advisoryCounts = new Map(
    (
      useProductList(products.slice(0, MAX_PRODUCTS_PER_REQUEST).map((p) => p.slug)).data?.items ??
      []
    ).map(
      (p) => [p.slug, Object.values(p.advisories.bySeverity).reduce((a, n) => a + n, 0)] as const,
    ),
  );
  const scopeParams = () =>
    new URLSearchParams(filters.product ? { product: filters.product } : { category: slug });
  return (
    <>
      {products.length === 0 && <EmptyState>No Products in this Category yet.</EmptyState>}
      {products.length > 0 && (
        <LongOptionList
          options={products}
          nameOf={(p) => p.name}
          countOf={(p) => advisoryCounts.get(p.slug)}
          isSelected={(p) => p.slug === filters.product}
          noun="products"
        >
          {(shown) => (
            <ul aria-label="Products" className="flex flex-wrap gap-2">
              {shown.map((p) => {
                const selected = filters.product === p.slug;
                return (
                  <li key={p.slug}>
                    <Button
                      size="small"
                      pressed={selected}
                      onClick={() =>
                        navigate({
                          search: { tab, ...filters, product: selected ? undefined : p.slug },
                        })
                      }
                    >
                      {p.name}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </LongOptionList>
      )}
      <PageTabs
        tabs={[
          { id: "advisories", label: "Advisories" },
          { id: "fix-first", label: "Fix this first" },
          { id: "bulletins", label: "News" },
        ]}
        current={tab}
      >
        {tab === "advisories" && (
          <FilteredAdvisoryList
            filters={filters}
            showCategory={false}
            onChange={(next) => navigate({ search: { ...next, tab } })}
            params={advisoryListParams(scoped)}
            empty={`No Advisories for ${name} match these filters.`}
          />
        )}
        {tab === "fix-first" && (
          <FilteredFixFirstList
            filters={filters}
            onChange={(next) => navigate({ search: { ...next, tab } })}
            scope={scopeParams()}
            empty={`No Advisories for ${name} yet.`}
          />
        )}
        {tab === "bulletins" && (
          <BulletinList params={scopeParams()} empty={`No Bulletins for ${name} yet.`} />
        )}
      </PageTabs>
    </>
  );
}
