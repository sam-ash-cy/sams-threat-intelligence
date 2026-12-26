import {
  type EcosystemPackagesResponse,
  ecosystemPageTitle,
  osvEcosystemNameSchema,
} from "@sti/core";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useEcosystemPackages, useEcosystems } from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { HeroFeedLink } from "../ui/feed-link.tsx";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { Pagination, pageOf, usePageNumber, withPage } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SeverityCounts } from "../ui/severity-counts.tsx";
import { ECOSYSTEM_LANGUAGES } from "./ecosystem-languages.ts";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/ecosystems/$name");

const count = (n: number | undefined) => (n === undefined ? "–" : n.toLocaleString("en"));
const cell = "py-2.5 pr-3 align-middle";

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
          { label: "Packages", value: count(packages.data?.total) },
          { label: "Advisories", value: count(summary?.advisoryCount) },
          { label: "Critical", value: count(summary?.bySeverity.critical), tone: "red" },
          {
            label: "Exploited",
            value: count(summary?.exploitedCount),
            tone: "red",
            link: {
              to: "/ecosystems/$name",
              params: { name },
              search: { tab: "advisories", exploited: true },
            },
          },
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
  const top = useRef<HTMLElement>(null);
  const words = find.trim().toLowerCase();
  const shown =
    words === "" ? data.items : data.items.filter((p) => p.name.toLowerCase().includes(words));
  return (
    <section ref={top} aria-label="Packages" className="scroll-mt-24 space-y-3">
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
          The {data.items.length.toLocaleString("en")} packages with the newest advisories, of{" "}
          {data.total.toLocaleString("en")}. Search the advisories for any other.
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
                className="text-accent hover:underline"
              >
                Show advisories naming “{find.trim()}”
              </Link>
            </>
          ) : (
            `No package is called “${find.trim()}”.`
          )}
        </EmptyState>
      ) : (
        <Card className="p-0! px-4!">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">{ecosystem} packages, newest advisory first</caption>
            <thead className="text-dense text-text-secondary">
              <tr>
                <th scope="col" className={`${cell} font-normal`}>
                  Package
                </th>
                <th scope="col" className={`${cell} font-normal`}>
                  Advisories by severity
                </th>
                <th scope="col" className={`${cell} hidden font-normal sm:table-cell`}>
                  Newest advisory
                </th>
              </tr>
            </thead>
            <tbody>
              {pageOf(shown, page).map((p) => (
                <tr key={p.name} className="border-hairline border-t">
                  <th scope="row" className={`${cell} font-normal [overflow-wrap:anywhere]`}>
                    <Link
                      to="/ecosystems/$name"
                      params={{ name: ecosystem }}
                      search={{ tab: "advisories", package: p.name }}
                      className="font-mono font-semibold text-accent hover:underline"
                    >
                      {p.name}
                    </Link>
                  </th>
                  <td className={cell}>
                    <SeverityCounts
                      bySeverity={p.bySeverity}
                      label={`Advisories of ${p.name} by severity`}
                    />
                  </td>
                  <td className={`${cell} hidden text-text-secondary sm:table-cell`}>
                    <RelativeTime iso={p.newestAt?.toISOString() ?? null} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {shown.length > 0 && (
        <Pagination page={page} total={shown.length} label="Packages" top={top} />
      )}
    </section>
  );
}
