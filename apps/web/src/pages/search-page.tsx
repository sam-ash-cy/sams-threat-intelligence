import type { SearchResponse } from "@sti/core";
import { FIXED_PAGE_TITLES, parseSearchQuery } from "@sti/core";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { useSearch } from "../api/api-queries.ts";
import { SEVERITY_LABELS } from "../filters/advisory-filters.ts";
import { BulletinRow, BulletinTableHead } from "../ui/bulletin-row.tsx";
import { CategoryLinks } from "../ui/category-links.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SeverityScore } from "../ui/severity-score.tsx";
import { SiteSearchForm } from "../ui/site-search-form.tsx";
import { THREAT_KIND_LABELS } from "./threat-profile-page.tsx";

const route = getRouteApi("/search");
const linkClass = "inline-flex min-h-target items-center text-accent";

/**
 * `/search?q=`: one search across everything, grouped by type.
 * A query that is only an ID opens its record at once.
 */
export function SearchPage() {
  const { q = "" } = route.useSearch();
  usePageTitle(q === "" ? FIXED_PAGE_TITLES["/search"] : `Search: ${q}`);
  const results = useSearch(q);
  const navigate = useNavigate();
  const idMatch = results.data?.idMatch ?? null;

  useEffect(() => {
    if (idMatch?.kind === "advisory") {
      void navigate({ to: "/advisories/$id", params: { id: idMatch.id }, replace: true });
    } else if (idMatch?.kind === "category") {
      void navigate({ to: "/categories/$slug", params: { slug: idMatch.slug }, replace: true });
    }
  }, [idMatch, navigate]);

  return (
    <>
      <PageHero
        eyebrow="Search"
        title="Search"
        description={
          <p>
            Find a CVE, product, vendor, category, threat profile or news item. An ID such as a CVE,
            GHSA or CWE opens its page.
          </p>
        }
        art={<HeroArt glyph="search" />}
      >
        <div className="max-w-3xl">
          <SiteSearchForm key={q} defaultValue={q} large />
        </div>
      </PageHero>
      {q === "" ? (
        <SearchHelp />
      ) : (
        <QueryState query={results} what="search results">
          {(data) => <SearchResults q={q} data={data} />}
        </QueryState>
      )}
    </>
  );
}

const EXAMPLES: readonly { q: string; what: string }[] = [
  { q: "wordpress", what: "a product by name" },
  { q: "CVE-2024-3094", what: "open an advisory by its ID" },
  { q: "kev:true php", what: "known exploited PHP advisories" },
  { q: "severity:critical ecosystem:npm", what: "critical npm advisories" },
  { q: "cwe:89", what: "SQL injection advisories" },
  { q: "epss>0.5", what: "advisories likely to be exploited soon" },
];

/** What can be typed, as examples that run when clicked. */
function SearchHelp() {
  return (
    <div className="space-y-2">
      <p className="text-text-secondary">
        Search products, vendors, categories, advisories, news and threat profiles by name or words.
        An ID such as a CVE, GHSA or CWE opens its page. Fields narrow the advisories.
      </p>
      <ul aria-label="Example searches" className="space-y-1">
        {EXAMPLES.map((e) => (
          <li key={e.q}>
            <Link to="/search" search={{ q: e.q }} className={linkClass}>
              <code>{e.q}</code>
            </Link>
            <span className="text-text-secondary">, {e.what}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A section title with how many match in all, so a visitor sees where the matches are. */
const titled = (title: string, n: number) => `${title} (${n.toLocaleString("en")})`;

type Group = { id: string; title: string; count: number };

/** Each group with its count, as links down to its section. Groups with no match are left out. */
function GroupLinks({ groups }: { groups: readonly Group[] }) {
  const shown = groups.filter((g) => g.count > 0);
  if (shown.length < 2) return null;
  return (
    <nav aria-label="Result groups">
      <ul className="flex flex-wrap gap-2">
        {shown.map((g) => (
          <li key={g.id}>
            <a
              href={`#${g.id}`}
              className="inline-flex min-h-control items-center gap-2 rounded-full border border-hairline bg-surface px-3.5 font-semibold hover:border-border"
            >
              {g.title}
              <span className="font-mono text-dense text-text-secondary tabular-nums">
                {g.count.toLocaleString("en")}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** "All N": the group's own list, paged, when it has more than the few shown here. */
function AllLink({
  count,
  shown,
  children,
}: {
  count: number;
  shown: number;
  children: ReactNode;
}) {
  if (count <= shown) return null;
  return <div className="pt-1">{children}</div>;
}

const LOOKS_LIKE_ID = /^(CVE-\d{4}-\d+|GHSA(-[a-z0-9]{4}){3})$/i;

function SearchResults({ q, data }: { q: string; data: SearchResponse }) {
  const found =
    data.advisories.length +
    data.products.length +
    data.vendors.length +
    data.categories.length +
    data.bulletins.length +
    data.threatProfiles.length;
  const { counts } = data;
  // Other lists match names, so their links carry the words without field filters.
  const words = parseSearchQuery(q).text;
  return (
    <div className="space-y-6">
      <GroupLinks
        groups={[
          { id: "products", title: "Products", count: counts.products },
          { id: "vendors", title: "Vendors", count: counts.vendors },
          { id: "advisories", title: "Advisories", count: counts.advisories },
          { id: "categories", title: "Categories", count: counts.categories },
          { id: "threat-profiles", title: "Threat profiles", count: counts.threatProfiles },
          { id: "news", title: "News", count: counts.bulletins },
        ]}
      />
      {data.filter !== null && (
        <p className="text-text-secondary">Advisories filtered to: {data.filter}.</p>
      )}
      {found === 0 && (
        <EmptyState>
          {LOOKS_LIKE_ID.test(q.trim())
            ? `No advisory with the ID ${q.trim()} is stored yet. New IDs appear after the next Sync.`
            : `No matches for “${q}”. Try fewer words, or a product or vendor name.`}
        </EmptyState>
      )}
      {data.products.length > 0 && (
        <PageSection id="products" title={titled("Products", counts.products)}>
          <LinkList
            label="Products found"
            items={data.products.map((p) => ({
              key: p.slug,
              link: (
                <Link to="/products/$slug" params={{ slug: p.slug }} className={linkClass}>
                  {p.name}
                </Link>
              ),
            }))}
          />
          <AllLink count={counts.products} shown={data.products.length}>
            <Link to="/products" search={{ q: words }} className={linkClass}>
              All {counts.products.toLocaleString("en")} products matching “{words}”
            </Link>
          </AllLink>
        </PageSection>
      )}
      {data.vendors.length > 0 && (
        <PageSection id="vendors" title={titled("Vendors", counts.vendors)}>
          <LinkList
            label="Vendors found"
            items={data.vendors.map((v) => ({
              key: v.slug,
              link: (
                <Link to="/vendors/$slug" params={{ slug: v.slug }} className={linkClass}>
                  {v.name}
                </Link>
              ),
            }))}
          />
          <AllLink count={counts.vendors} shown={data.vendors.length}>
            <Link to="/vendors" search={{ q: words }} className={linkClass}>
              All {counts.vendors.toLocaleString("en")} vendors matching “{words}”
            </Link>
          </AllLink>
        </PageSection>
      )}
      {data.advisories.length > 0 && (
        <PageSection id="advisories" title={titled("Advisories", counts.advisories)}>
          <ul aria-label="Advisories found">
            {data.advisories.map((a) => (
              <li key={a.id}>
                <Link
                  to="/advisories/$id"
                  params={{ id: a.id }}
                  data-row=""
                  className="flex min-h-10 items-center gap-3 border-hairline border-b bg-surface px-3 py-2 text-dense hover:bg-page"
                >
                  <SeverityScore severity={a.severity} size="small">
                    {SEVERITY_LABELS[a.severity]}
                  </SeverityScore>
                  <span className="shrink-0 font-mono">{a.id}</span>
                  <span className="truncate text-text-secondary">{a.title}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/" search={{ q }} className={linkClass}>
            {/* The list shows only Advisories matched to tracked products, so no count here. */}
            See the advisories matching “{q}” for tracked products, with filters
          </Link>
        </PageSection>
      )}
      {data.categories.length > 0 && (
        <PageSection id="categories" title={titled("Categories", counts.categories)}>
          <CategoryLinks categories={data.categories} label="Categories found" />
        </PageSection>
      )}
      {data.threatProfiles.length > 0 && (
        <PageSection id="threat-profiles" title={titled("Threat profiles", counts.threatProfiles)}>
          <LinkList
            label="Threat profiles found"
            items={data.threatProfiles.map((p) => ({
              key: `${p.sourceId} ${p.externalId}`,
              link: (
                <Link
                  to="/threat-profiles/$sourceId/$externalId"
                  params={{ sourceId: p.sourceId, externalId: p.externalId }}
                  className={linkClass}
                >
                  {p.name}
                  <span className="ml-1 text-dense text-text-secondary">
                    ({THREAT_KIND_LABELS[p.kind].toLowerCase()})
                  </span>
                </Link>
              ),
            }))}
          />
          <AllLink count={counts.threatProfiles} shown={data.threatProfiles.length}>
            <Link to="/threat-profiles" search={{ q: words }} className={linkClass}>
              All {counts.threatProfiles.toLocaleString("en")} threat profiles matching “{words}”
            </Link>
          </AllLink>
        </PageSection>
      )}
      {data.bulletins.length > 0 && (
        <PageSection id="news" title={titled("News", counts.bulletins)}>
          <div className="@container overflow-hidden rounded-button border border-hairline bg-surface">
            <BulletinTableHead />
            <ul aria-label="News found">
              {data.bulletins.map((b) => (
                <li
                  key={`${b.source.id} ${b.url} ${b.title}`}
                  className="border-divider border-b last:border-b-0"
                >
                  <BulletinRow bulletin={b} />
                </li>
              ))}
            </ul>
          </div>
          <AllLink count={counts.bulletins} shown={data.bulletins.length}>
            <Link to="/news" search={{ q: words }} className={linkClass}>
              All {counts.bulletins.toLocaleString("en")} news items matching “{words}”
            </Link>
          </AllLink>
        </PageSection>
      )}
    </div>
  );
}

function LinkList({ label, items }: { label: string; items: { key: string; link: ReactNode }[] }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-4">
      {items.map((i) => (
        <li key={i.key}>{i.link}</li>
      ))}
    </ul>
  );
}
