import type { SearchResponse } from "@sti/core";
import { FIXED_PAGE_TITLES, parseSearchQuery, SEVERITY_LABELS } from "@sti/core";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { useSearch } from "../api/api-queries.ts";
import { BULLETIN_COLUMNS, BulletinRow, bulletinKey } from "../ui/bulletin-row.tsx";
import { CategoryLinks } from "../ui/category-links.tsx";
import { countText } from "../ui/count-text.ts";
import { HeroArt } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import {
  type LinkRowColumns,
  LinkRowList,
  LinkRowTable,
  linkRowClass,
} from "../ui/link-row-table.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SeverityScore } from "../ui/severity-score.tsx";
import { SiteSearchForm } from "../ui/site-search-form.tsx";
import { THREAT_KIND_LABELS, ThreatProfileLink } from "../ui/threat-profile-link.tsx";

const route = getRouteApi("/search");
const listed = linkClass("listed");
/** The search answer has no Product, exploited or fix cell, so this Advisory table is shorter. */
const FOUND_COLUMNS: LinkRowColumns = {
  widths: "@2xl:grid-cols-[4.5rem_11rem_minmax(0,1fr)]",
  labels: ["Severity", "ID", "Title"],
};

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
          <SiteSearchForm defaultValue={q} large />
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
            <Link to="/search" search={{ q: e.q }} className={listed}>
              <code>{e.q}</code>
            </Link>
            <span className="text-text-secondary">, {e.what}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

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
                {countText(g.count)}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * One kind of result, titled with how many match in all, so a visitor sees where the
 * matches are. `all` links to the kind's own paged list when it has more than are shown.
 */
function FoundGroup({
  id,
  title,
  count,
  shown,
  all,
  children,
}: Group & {
  shown: number;
  all?: {
    to: "/products" | "/vendors" | "/threat-profiles" | "/news";
    words: string;
    what: string;
  };
  children: ReactNode;
}) {
  if (shown === 0) return null;
  return (
    <PageSection id={id} title={`${title} (${countText(count)})`}>
      {children}
      {all && count > shown && (
        <div className="pt-1">
          <Link to={all.to} search={{ q: all.words }} className={listed}>
            All {countText(count)} {all.what} matching “{all.words}”
          </Link>
        </div>
      )}
    </PageSection>
  );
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
  const groups = {
    products: { id: "products", title: "Products", count: counts.products },
    vendors: { id: "vendors", title: "Vendors", count: counts.vendors },
    advisories: { id: "advisories", title: "Advisories", count: counts.advisories },
    categories: { id: "categories", title: "Categories", count: counts.categories },
    threats: { id: "threat-profiles", title: "Threat profiles", count: counts.threatProfiles },
    news: { id: "news", title: "News", count: counts.bulletins },
  };
  return (
    <div className="space-y-6">
      <GroupLinks groups={Object.values(groups)} />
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
      <FoundGroup
        {...groups.products}
        shown={data.products.length}
        all={{ to: "/products", words, what: "products" }}
      >
        <LinkList
          label="Products found"
          items={data.products.map((p) => ({
            key: p.slug,
            link: (
              <Link to="/products/$slug" params={{ slug: p.slug }} className={listed}>
                {p.name}
              </Link>
            ),
          }))}
        />
      </FoundGroup>
      <FoundGroup
        {...groups.vendors}
        shown={data.vendors.length}
        all={{ to: "/vendors", words, what: "vendors" }}
      >
        <LinkList
          label="Vendors found"
          items={data.vendors.map((v) => ({
            key: v.slug,
            link: (
              <Link to="/vendors/$slug" params={{ slug: v.slug }} className={listed}>
                {v.name}
              </Link>
            ),
          }))}
        />
      </FoundGroup>
      <FoundGroup {...groups.advisories} shown={data.advisories.length}>
        <LinkRowTable columns={FOUND_COLUMNS}>
          <LinkRowList label="Advisories found" items={data.advisories} itemKey={(a) => a.id}>
            {(a) => (
              <Link
                to="/advisories/$id"
                params={{ id: a.id }}
                data-row=""
                className={`${linkRowClass(FOUND_COLUMNS)} min-h-10 py-2 text-dense`}
              >
                <span>
                  <SeverityScore severity={a.severity} size="small">
                    {SEVERITY_LABELS[a.severity]}
                  </SeverityScore>
                </span>
                <span className="shrink-0 font-mono">{a.id}</span>
                <span className="min-w-0 truncate text-text-secondary max-@2xl:basis-full">
                  {a.title}
                </span>
              </Link>
            )}
          </LinkRowList>
        </LinkRowTable>
        <Link to="/" search={{ q }} className={listed}>
          {/* The list shows only Advisories matched to tracked products, so no count here. */}
          See the advisories matching “{q}” for tracked products, with filters
        </Link>
      </FoundGroup>
      <FoundGroup {...groups.categories} shown={data.categories.length}>
        <CategoryLinks categories={data.categories} label="Categories found" />
      </FoundGroup>
      <FoundGroup
        {...groups.threats}
        shown={data.threatProfiles.length}
        all={{ to: "/threat-profiles", words, what: "threat profiles" }}
      >
        <LinkList
          label="Threat profiles found"
          items={data.threatProfiles.map((p) => ({
            key: `${p.sourceId} ${p.externalId}`,
            link: (
              <ThreatProfileLink profile={p} look="listed">
                <span className="ml-1 text-dense text-text-secondary">
                  ({THREAT_KIND_LABELS[p.kind].toLowerCase()})
                </span>
              </ThreatProfileLink>
            ),
          }))}
        />
      </FoundGroup>
      <FoundGroup
        {...groups.news}
        shown={data.bulletins.length}
        all={{ to: "/news", words, what: "news items" }}
      >
        <LinkRowTable columns={BULLETIN_COLUMNS}>
          <LinkRowList label="News found" items={data.bulletins} itemKey={bulletinKey}>
            {(b) => <BulletinRow bulletin={b} />}
          </LinkRowList>
        </LinkRowTable>
      </FoundGroup>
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
