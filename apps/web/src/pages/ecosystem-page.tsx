import {
  type EcosystemPackagesResponse,
  ecosystemPageTitle,
  osvEcosystemNameSchema,
} from "@sti/core";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useEcosystemPackages, useEcosystems } from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { Button } from "../ui/button.tsx";
import { countText } from "../ui/count-text.ts";
import { DataTable } from "../ui/data-table.tsx";
import { filterEntries } from "../ui/filter-by-name.ts";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { advisoryCountStats, HeroFeedLink } from "../ui/hero-actions.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { PagedRows, usePageNumber, withPage } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SeverityCounts } from "../ui/severity-counts.tsx";
import { ECOSYSTEM_LANGUAGES } from "./ecosystem-languages.ts";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/ecosystems/$name");

/**
 * `/ecosystems/:name`: the packages this ecosystem's Advisories name, newest Advisory
 * first, and a tab of those Advisories with the shared filters in the URL.
 */
export function EcosystemPage() {
  const { name } = route.useParams();
  // A name OSV does not spell this way is no ecosystem; the server says 404 too.
  if (!osvEcosystemNameSchema.safeParse(name).success)
    return <NotFoundPage what="package ecosystem" />;
  return <EcosystemDetails name={name} />;
}

function EcosystemDetails({ name }: { name: string }) {
  const { tab = "packages", package: pkg, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  usePageTitle(ecosystemPageTitle(name));
  const summary = useEcosystems().data?.items.find((e) => e.name === name);
  const packages = useEcosystemPackages(name);
  const language = ECOSYSTEM_LANGUAGES[name];
  const params = advisoryListParams(filters);
  params.set("ecosystem", name);
  if (pkg !== undefined) params.set("package", pkg);
  return (
    <>
      <PageHero
        crumbs={[{ label: "Package ecosystems", link: { to: "/ecosystems" } }, { label: name }]}
        eyebrow={
          <>
            <span>Package ecosystem</span>
            {language !== undefined && <span>{language}</span>}
          </>
        }
        title={ecosystemPageTitle(name)}
        description={`Advisories that name a ${name} package, including packages that are not in the catalog.`}
        actions={
          <HeroFeedLink
            href={`/feeds/ecosystems/${encodeURIComponent(name)}.atom`}
            what={`${name} advisories`}
          />
        }
        stats={[
          { label: "Packages", value: countText(packages.data?.total) },
          ...advisoryCountStats(
            { to: "/ecosystems/$name", params: { name } },
            {
              advisories: summary?.advisoryCount,
              exploited: summary?.exploitedCount,
              critical: summary?.bySeverity.critical,
            },
          ),
        ]}
        art={<HeroArt glyph="package" />}
      />
      <div className="space-y-4">
        <PageTabs
          tabs={[
            { id: "packages", label: "Packages" },
            { id: "advisories", label: "Latest advisories" },
          ]}
          current={tab}
        >
          {tab === "packages" ? (
            <QueryState query={packages} what={`the ${name} packages`} loading={<SkeletonRows />}>
              {(data) => <PackageTable ecosystem={name} data={data} />}
            </QueryState>
          ) : (
            <div className="space-y-4">
              {pkg !== undefined && (
                <p role="status" className="flex flex-wrap items-center gap-2">
                  Only advisories naming <span className="font-mono font-semibold">{pkg}</span>.
                  <Button onClick={() => navigate({ search: { ...filters, tab } })}>
                    Show every package
                  </Button>
                </p>
              )}
              <FilteredAdvisoryList
                filters={filters}
                onChange={(next) => navigate({ search: { ...next, tab, package: pkg } })}
                params={params}
                empty={`No ${pkg ?? name} advisories match these filters.`}
              />
            </div>
          )}
        </PageTabs>
      </div>
    </>
  );
}

function PackageTable({ ecosystem, data }: { ecosystem: string; data: EcosystemPackagesResponse }) {
  const [find, setFind] = useState("");
  const page = usePageNumber();
  const navigate = useNavigate();
  const shown = filterEntries(data.items, find);
  return (
    <section aria-label="Packages" className="space-y-3">
      <SearchInput
        aria-label={`Filter ${ecosystem} packages by name`}
        placeholder="Filter packages by name"
        className="w-full sm:w-80"
        value={find}
        onChange={(e) => {
          setFind(e.target.value);
          if (page > 1)
            void navigate({
              to: ".",
              search: withPage("page", 1),
              replace: true,
              resetScroll: false,
            });
        }}
      />
      {data.total > data.items.length && (
        <p className="text-dense text-text-secondary">
          The {countText(data.items.length)} packages with the newest advisories, of{" "}
          {countText(data.total)}. Search the advisories for any other.
        </p>
      )}
      {shown.length === 0 ? (
        <EmptyState>
          {data.items.length === 0 ? (
            `No ${ecosystem} package is named yet.`
          ) : data.total > data.items.length ? (
            // Only the newest packages are here, so a miss does not mean it has none.
            <>
              “{find.trim()}” is not among the packages shown.{" "}
              <Link
                to="/ecosystems/$name"
                params={{ name: ecosystem }}
                search={{ tab: "advisories", package: find.trim() }}
                className={linkClass()}
              >
                Show advisories naming “{find.trim()}”
              </Link>
            </>
          ) : (
            `No package is called “${find.trim()}”.`
          )}
        </EmptyState>
      ) : (
        <PagedRows items={shown} label="Packages">
          {(rows) => (
            <DataTable
              caption={`${ecosystem} packages, newest advisory first`}
              columns={[
                {
                  label: "Package",
                  rowHeader: true,
                  cell: (p) => (
                    <Link
                      to="/ecosystems/$name"
                      params={{ name: ecosystem }}
                      search={{ tab: "advisories", package: p.name }}
                      className={`font-mono ${linkClass("name")}`}
                    >
                      {p.name}
                    </Link>
                  ),
                },
                {
                  label: "Advisories by severity",
                  cell: (p) => <SeverityCounts bySeverity={p.bySeverity} of={p.name} />,
                },
                {
                  label: "Newest advisory",
                  className: "hidden sm:table-cell",
                  cell: (p) => (
                    <span className="text-text-secondary">
                      <RelativeTime iso={p.newestAt?.toISOString() ?? null} />
                    </span>
                  ),
                },
              ]}
              rows={rows}
              rowKey={(p) => p.name}
            />
          )}
        </PagedRows>
      )}
    </section>
  );
}
