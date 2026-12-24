import type { SearchResponse } from "@sti/core";
import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { useSearch } from "../api/api-queries.ts";
import { BulletinRow } from "../ui/bulletin-row.tsx";
import { CategoryLinks } from "../ui/category-links.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SeverityBadge } from "../ui/severity-badge.tsx";
import { SiteSearchForm } from "../ui/site-search-form.tsx";
import { THREAT_KIND_LABELS } from "./threat-profile-page.tsx";

const route = getRouteApi("/search");
const linkClass = "inline-flex min-h-target items-center text-accent";

/**
 * `/search?q=`: one search across everything, grouped by type (ADR-0048).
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
    <div className="space-y-4">
      <PageHeader title="Search" />
      <SiteSearchForm key={q} defaultValue={q} />
      {q === "" ? (
        <p className="text-text-secondary">
          Search Products, Vendors, Categories, Advisories, Bulletins and threat profiles by name or
          words, open an ID such as a CVE, GHSA or CWE, or filter Advisories with fields such as{" "}
          <code>kev:true</code>, <code>cwe:89</code>, <code>epss&gt;0.5</code>,{" "}
          <code>severity:critical</code> or <code>ecosystem:npm</code>.
        </p>
      ) : (
        <QueryState query={results} what="search results">
          {(data) => <SearchResults q={q} data={data} />}
        </QueryState>
      )}
    </div>
  );
}

function SearchResults({ q, data }: { q: string; data: SearchResponse }) {
  const found =
    data.advisories.length +
    data.products.length +
    data.vendors.length +
    data.categories.length +
    data.bulletins.length +
    data.threatProfiles.length;
  return (
    <div className="space-y-6">
      {data.filter !== null && (
        <p className="text-text-secondary">Advisories filtered to: {data.filter}.</p>
      )}
      {found === 0 && <EmptyState>Nothing matches “{q}”.</EmptyState>}
      {data.advisories.length > 0 && (
        <PageSection title="Advisories">
          <ul aria-label="Advisories found">
            {data.advisories.map((a) => (
              <li key={a.id}>
                <Link
                  to="/advisories/$id"
                  params={{ id: a.id }}
                  data-row=""
                  className="flex min-h-10 items-center gap-3 border-hairline border-b bg-surface px-3 py-2 text-dense hover:bg-page"
                >
                  <SeverityBadge severity={a.severity} />
                  <span className="shrink-0 font-mono">{a.id}</span>
                  <span className="truncate text-text-secondary">{a.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </PageSection>
      )}
      {data.products.length > 0 && (
        <PageSection title="Products">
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
        </PageSection>
      )}
      {data.vendors.length > 0 && (
        <PageSection title="Vendors">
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
        </PageSection>
      )}
      {data.categories.length > 0 && (
        <PageSection title="Categories">
          <CategoryLinks categories={data.categories} label="Categories found" />
        </PageSection>
      )}
      {data.threatProfiles.length > 0 && (
        <PageSection title="Threat profiles">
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
                  <span className="ml-1 text-text-secondary text-xs">
                    {THREAT_KIND_LABELS[p.kind]}
                  </span>
                </Link>
              ),
            }))}
          />
        </PageSection>
      )}
      {data.bulletins.length > 0 && (
        <PageSection title="Bulletins">
          <ul aria-label="Bulletins found" className="@container">
            {data.bulletins.map((b) => (
              <li key={`${b.source.id} ${b.url} ${b.title}`}>
                <BulletinRow bulletin={b} />
              </li>
            ))}
          </ul>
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
