import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useRef } from "react";
import { useEcosystems } from "../api/api-queries.ts";
import { buttonClass } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { filterEntries } from "../ui/filter-by-name.ts";
import { ExternalIcon, HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { Pagination, pageOf, usePageNumber } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SeverityCounts } from "../ui/severity-counts.tsx";
import { ECOSYSTEM_LANGUAGES } from "./ecosystem-languages.ts";

const route = getRouteApi("/ecosystems");
const count = (n: number | undefined) => (n === undefined ? "–" : n.toLocaleString("en"));
const cell = "py-2.5 pr-3 align-middle";

/**
 * `/ecosystems`: every package ecosystem the Advisories name (npm, PyPI, Maven
 * and so on), most Advisories first, for a developer who thinks in packages
 * rather than Products.
 */
export function EcosystemsPage() {
  const page = usePageNumber();
  const top = useRef<HTMLDivElement>(null);
  usePageTitle(FIXED_PAGE_TITLES["/ecosystems"]);
  const { q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  const ecosystems = useEcosystems();
  const items = ecosystems.data?.items;
  return (
    <>
      <PageHero
        eyebrow="Catalogue"
        title="Package ecosystems"
        description="Advisories that name a package in a registry such as npm, PyPI or Maven. This counts every stored advisory, not only those for products in the catalog."
        actions={
          <a
            href="https://osv.dev/"
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("on-dark", "large")}
          >
            About OSV
            <ExternalIcon />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        }
        stats={[
          { label: "Ecosystems", value: count(items?.length) },
          {
            label: "Packages tracked",
            value: count(items?.reduce((sum, e) => sum + e.packageCount, 0)),
          },
        ]}
        art={<HeroArt glyph="package" />}
      >
        <div className="max-w-2xl">
          <SearchInput
            aria-label="Filter ecosystems by name or language"
            placeholder="Filter ecosystems by name or language"
            value={q}
            onChange={(e) =>
              navigate({ search: { q: e.target.value || undefined }, replace: true })
            }
          />
        </div>
      </PageHero>
      <QueryState query={ecosystems} what="the ecosystems" loading={<SkeletonRows />}>
        {({ items }) => {
          if (items.length === 0)
            return (
              <EmptyState>
                No advisory names a package yet. They appear after the OSV and GitHub data sources
                sync.
              </EmptyState>
            );
          const shown = filterEntries(
            items.map((e) => ({ ...e, detail: ECOSYSTEM_LANGUAGES[e.name] ?? null })),
            q,
          );
          if (shown.length === 0)
            return <EmptyState>No ecosystem is called “{q.trim()}”.</EmptyState>;
          return (
            <div ref={top} className="scroll-mt-24 space-y-3">
              <Card className="p-0! px-4!">
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">Package ecosystems, most advisories first</caption>
                  <thead className="text-dense text-text-secondary">
                    <tr>
                      <th scope="col" className={`${cell} font-normal`}>
                        Ecosystem
                      </th>
                      <th scope="col" className={`${cell} hidden font-normal md:table-cell`}>
                        Language
                      </th>
                      <th
                        scope="col"
                        className={`${cell} hidden text-right font-normal sm:table-cell`}
                      >
                        Packages tracked
                      </th>
                      <th scope="col" className={`${cell} font-normal`}>
                        Advisories by severity
                      </th>
                      <th scope="col" className={`${cell} hidden font-normal lg:table-cell`}>
                        Newest
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageOf(shown, page).map((e) => (
                      <tr key={e.name} className="border-hairline border-t">
                        <th scope="row" className={`${cell} font-normal`}>
                          <Link
                            to="/ecosystems/$name"
                            params={{ name: e.name }}
                            className="font-semibold text-accent hover:underline"
                          >
                            {e.name}
                          </Link>
                          <span className="block text-dense text-text-secondary tabular-nums md:hidden">
                            {[e.detail, `${count(e.packageCount)} packages`]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </th>
                        <td className={`${cell} hidden text-text-secondary md:table-cell`}>
                          {e.detail ?? "–"}
                        </td>
                        <td className={`${cell} hidden text-right tabular-nums sm:table-cell`}>
                          {count(e.packageCount)}
                        </td>
                        <td className={cell}>
                          <SeverityCounts
                            bySeverity={e.bySeverity}
                            label={`${e.name} advisories by severity`}
                          />
                          {e.exploitedCount > 0 && (
                            <span className="mt-1 block text-critical text-dense">
                              {count(e.exploitedCount)} exploited
                            </span>
                          )}
                        </td>
                        <td className={`${cell} hidden text-text-secondary lg:table-cell`}>
                          <RelativeTime iso={e.newestAt?.toISOString() ?? null} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
              <Pagination page={page} total={shown.length} label="Ecosystems" top={top} />
            </div>
          );
        }}
      </QueryState>
    </>
  );
}
