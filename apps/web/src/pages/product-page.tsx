import type { ProductPageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useFixFirst, useProduct } from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { buttonClass } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { ExternalLink, isWebUrl } from "../ui/external-link.tsx";
import { FeedLink, HeroFeedLink } from "../ui/feed-link.tsx";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import { ExternalIcon, FlameIcon, GlyphIcon, HeroArt } from "../ui/icons.tsx";
import { LifecycleSummary, RecentReleases } from "../ui/lifecycle-summary.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState, SkeletonPage } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { ProductFixesList } from "../ui/product-fixes-list.tsx";
import { ProductStats } from "../ui/product-stats.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { ShowMoreList } from "../ui/show-more.tsx";
import { SourceStatus } from "../ui/source-status.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/products/$slug");

/** Fix this first sits above the tabs, so it shows the top of each list and links to the rest. */
const FIX_FIRST_SHOWN = 5;

function FixFirstBox({ product: p }: { product: ProductPageResponse }) {
  const params = new URLSearchParams({ product: p.slug, limit: String(FIX_FIRST_SHOWN) });
  // The same query FixFirstList runs, so it is read once; a full list may have more.
  const { data } = useFixFirst(params);
  const full =
    data !== undefined && (data.total > FIX_FIRST_SHOWN || data.possibleTotal > FIX_FIRST_SHOWN);
  return (
    <Card
      as="section"
      aria-labelledby="fix-first"
      className="space-y-3 border-l-4 border-l-critical"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="fix-first" className="flex items-center gap-2 font-semibold text-heading">
          <GlyphIcon glyph="target" size={18} />
          Fix this first
        </h2>
        {full && (
          <Link
            to="/fix-first"
            search={{ product: p.slug }}
            className="inline-flex min-h-target items-center font-semibold text-accent hover:underline"
          >
            See the full Fix this first list for {p.name}
          </Link>
        )}
      </div>
      <FixFirstList params={params} preview empty={`No advisories for ${p.name} yet.`} />
    </Card>
  );
}

/**
 * `/products/:slug` in this order: the hero with its key actions and counts,
 * Fix this first, releases, feeds and identifiers, then tabs for Advisories
 * with their charts, Fixes, Releases and news, and Data sources.
 */
export function ProductPage() {
  const { slug } = route.useParams();
  const product = useProduct(slug);
  const p = product.data;
  usePageTitle(p && (p.vendor === null ? p.name : `${p.name} by ${p.vendor.name}`));

  return (
    <QueryState
      query={product}
      what="this Product"
      loading={<SkeletonPage />}
      notFound={<NotFoundPage what="Product" />}
    >
      {(p) => <ProductDetails product={p} />}
    </QueryState>
  );
}

const heroLink = "underline underline-offset-4 hover:text-on-navy";

function ProductHero({ product: p }: { product: ProductPageResponse }) {
  const firstCategory = p.categories[0];
  const latest = p.lifecycle.find((c) => c.latestVersion !== null);
  const release =
    latest !== undefined
      ? { version: latest.latestVersion, on: latest.latestOn }
      : p.releases[0] !== undefined
        ? { version: p.releases[0].version, on: p.releases[0].releasedOn }
        : null;
  return (
    <PageHero
      crumbs={[
        { label: "Categories", link: { to: "/categories" } },
        firstCategory && {
          label: firstCategory.name,
          link: { to: "/categories/$slug", params: { slug: firstCategory.slug } },
        },
        { label: p.name },
      ]}
      eyebrow={
        p.vendor === null ? (
          "Product"
        ) : (
          <>
            <span>Product</span>
            <Link to="/vendors/$slug" params={{ slug: p.vendor.slug }} className={heroLink}>
              {p.vendor.name}
            </Link>
          </>
        )
      }
      title={p.name}
      description={
        <div className="space-y-2">
          {p.description && <p>{p.description}</p>}
          {p.categories.length > 0 && (
            <p className="text-body">
              In{" "}
              {p.categories.map((c, i) => (
                <span key={c.slug}>
                  {i > 0 && ", "}
                  <Link to="/categories/$slug" params={{ slug: c.slug }} className={heroLink}>
                    {c.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
      }
      actions={
        <>
          <FollowButton slug={p.slug} name={p.name} />
          {p.stats.exploited > 0 && (
            <Link
              to="/products/$slug"
              params={{ slug: p.slug }}
              search={{ tab: "advisories", exploited: true }}
              className={buttonClass("red", "large")}
            >
              <FlameIcon />
              {p.stats.exploited.toLocaleString("en")} exploited
            </Link>
          )}
          <HeroFeedLink href={`/feeds/products/${p.slug}.atom`} what={`${p.name} advisories`} />
          {p.website && isWebUrl(p.website) && (
            <a
              href={p.website}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass("on-dark", "large")}
            >
              Website
              <ExternalIcon />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </>
      }
      stats={[
        {
          label: "Advisories",
          value: p.stats.advisories.toLocaleString("en"),
          link: { to: "/products/$slug", params: { slug: p.slug }, search: { tab: "advisories" } },
        },
        {
          label: "Exploited",
          value: p.stats.exploited.toLocaleString("en"),
          detail: "in CISA KEV",
          tone: "red",
          link: {
            to: "/products/$slug",
            params: { slug: p.slug },
            search: { tab: "advisories", exploited: true },
          },
        },
        {
          label: "Critical",
          value: p.stats.bySeverity.critical.toLocaleString("en"),
          tone: "red",
          link: {
            to: "/products/$slug",
            params: { slug: p.slug },
            search: { tab: "advisories", severity: "critical" },
          },
        },
        {
          label: "Latest release",
          value: <span className="font-mono">{release?.version ?? "–"}</span>,
          detail: release?.on ?? (release === null ? "not stated by our sources" : undefined),
        },
      ]}
      art={<HeroArt glyph="box" />}
    />
  );
}

function ProductDetails({ product: p }: { product: ProductPageResponse }) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <>
      <ProductHero product={p} />
      <div className="space-y-6">
        <FixFirstBox product={p} />
        <div className="grid gap-4 md:grid-cols-3">
          <Card as="section" aria-labelledby="releases" className="space-y-2">
            <h2 id="releases" className="font-semibold text-heading">
              Releases and support
            </h2>
            {p.lifecycle.length > 0 ? (
              <LifecycleSummary product={p} />
            ) : (
              <p className="text-text-secondary">
                Our sources state no release cycles for {p.name}.
              </p>
            )}
            {p.releases.length > 0 && (
              <Link
                to="/products/$slug"
                params={{ slug: p.slug }}
                search={{ tab: "bulletins" }}
                className="inline-flex min-h-target items-center text-accent hover:underline"
              >
                Recent releases ({p.releases.length})
              </Link>
            )}
          </Card>
          <Card as="section" aria-labelledby="feeds" className="space-y-2">
            <h2 id="feeds" className="font-semibold text-heading">
              Feeds
            </h2>
            <FeedLink href={`/feeds/products/${p.slug}.atom`} what={`${p.name} advisories`} />
            {p.feeds.length > 0 ? (
              <>
                <p className="text-dense text-text-secondary">News read from:</p>
                <ul className="space-y-1 text-dense">
                  {p.feeds.map((f) => (
                    <li key={f}>
                      <ExternalLink href={f} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-dense text-text-secondary">
                {p.name} has no news feeds in our catalog.
              </p>
            )}
          </Card>
          <Card as="section" aria-labelledby="identifiers" className="space-y-2">
            <h2 id="identifiers" className="font-semibold text-heading">
              Identifiers
            </h2>
            {p.identifiers.length > 0 ? (
              <>
                <p className="text-dense text-text-secondary">
                  An advisory is linked to {p.name} when a Source names one of these:
                </p>
                <ShowMoreList items={p.identifiers} noun="identifiers">
                  {(shown) => (
                    <ul aria-label="Identifiers" className="space-y-1 font-mono text-dense">
                      {shown.map((i) => (
                        <li key={i.label} className="break-all">
                          {i.label}
                        </li>
                      ))}
                    </ul>
                  )}
                </ShowMoreList>
              </>
            ) : (
              <p className="text-dense text-text-secondary">
                No identifiers yet, so no advisory can be linked to {p.name}.
              </p>
            )}
          </Card>
        </div>
        <PageTabs
          tabs={[
            { id: "advisories", label: `Advisories (${p.stats.advisories.toLocaleString("en")})` },
            { id: "fixes", label: "Fixes" },
            { id: "bulletins", label: "Releases and news" },
            { id: "coverage", label: "Data sources" },
          ]}
          current={tab}
        >
          {tab === "advisories" && (
            <div className="space-y-4">
              <ProductStats stats={p.stats} />
              <FilteredAdvisoryList
                filters={filters}
                onChange={(next) => navigate({ search: { ...next, tab } })}
                params={advisoryListParams(
                  { ...filters, product: undefined },
                  { products: [p.slug] },
                )}
                empty={`No advisories for ${p.name} match these filters.`}
              />
            </div>
          )}
          {tab === "fixes" && <ProductFixesList slug={p.slug} name={p.name} />}
          {tab === "bulletins" && (
            <div className="space-y-4">
              {p.releases.length > 0 && (
                <PageSection title="Recent releases">
                  <RecentReleases product={p} />
                </PageSection>
              )}
              <PageSection title="News">
                <BulletinList
                  params={new URLSearchParams({ product: p.slug })}
                  empty={
                    p.feeds.length > 0
                      ? `No news from ${p.name}'s feeds yet.`
                      : `${p.name} has no news feeds in our catalog.`
                  }
                />
              </PageSection>
            </div>
          )}
          {tab === "coverage" && <CoverageTab product={p} />}
        </PageTabs>
      </div>
    </>
  );
}

function CoverageTab({ product }: { product: ProductPageResponse }) {
  const { coverage, name } = product;
  // endoflife.date gives support dates, never Advisories, so it covers nothing by itself.
  const reporting = coverage.filter((s) => s.sourceId !== "endoflife-date");
  const why =
    reporting.length === 0
      ? "no data source can match its identifiers."
      : reporting.every((s) => s.status !== "working")
        ? "none of its data sources is working."
        : null;
  return (
    <div className="space-y-4">
      {why !== null && (
        <p role="status" className="rounded-control border border-border p-3">
          {name} is not covered: {why}
        </p>
      )}
      {coverage.length > 0 && (
        // Wide table pattern: scrolls sideways, first column stays.
        <section
          aria-label="Coverage table"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
          tabIndex={0}
          className="overflow-x-auto"
        >
          <table className="w-full min-w-xl border-collapse text-left text-dense">
            <caption className="sr-only">Data sources that cover {name}, and their health</caption>
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="sticky left-0 bg-page py-1 pr-3 font-normal">
                  Source
                </th>
                <th scope="col" className="py-1 font-normal">
                  Matches on
                </th>
                <th scope="col" className="py-1 font-normal">
                  Status
                </th>
                <th scope="col" className="py-1 font-normal">
                  Last synced
                </th>
              </tr>
            </thead>
            <tbody>
              {coverage.map((s) => (
                <tr key={s.sourceId} className="border-hairline border-t align-top">
                  <th scope="row" className="sticky left-0 bg-page py-2 pr-3 font-normal">
                    {s.name}
                  </th>
                  <td className="py-2 font-mono text-dense">
                    {s.matchesOn.map((m) => (
                      <div key={m}>{m}</div>
                    ))}
                  </td>
                  <td className="py-2">
                    {/* The error text is for the Admin page; visitors see only the status. */}
                    <SourceStatus status={s.status} />
                  </td>
                  <td className="py-2">
                    <RelativeTime iso={s.lastSuccessAt?.toISOString() ?? null} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
