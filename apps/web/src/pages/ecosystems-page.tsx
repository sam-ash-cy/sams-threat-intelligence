import { type EcosystemListResponse, FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useEcosystems } from "../api/api-queries.ts";
import { countOf, countText } from "../ui/count-text.ts";
import { DataTable, type TableColumn } from "../ui/data-table.tsx";
import { filterEntries } from "../ui/filter-by-name.ts";
import { HeroExternalLink } from "../ui/hero-actions.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { ListSearchBox } from "../ui/list-search-box.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { PagedRows } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SeverityCounts } from "../ui/severity-counts.tsx";
import { ECOSYSTEM_LANGUAGES } from "./ecosystem-languages.ts";

const route = getRouteApi("/ecosystems");

type EcosystemRow = EcosystemListResponse["items"][number] & {
  /** The programming languages that use it. */
  detail: string | null;
};

const COLUMNS: readonly TableColumn<EcosystemRow>[] = [
  {
    label: "Ecosystem",
    rowHeader: true,
    cell: (e) => (
      <>
        <Link to="/ecosystems/$name" params={{ name: e.name }} className={linkClass("name")}>
          {e.name}
        </Link>
        {/* On a phone the columns below are gone, so their facts stand under the name. */}
        <span className="flex flex-wrap gap-x-3 text-dense text-text-secondary tabular-nums md:hidden">
          {e.detail && <span>{e.detail}</span>}
          <span className="sm:hidden">{countOf(e.packageCount, "package")}</span>
        </span>
      </>
    ),
  },
  {
    label: "Language",
    className: "hidden text-text-secondary md:table-cell",
    cell: (e) => e.detail ?? "–",
  },
  {
    label: "Packages tracked",
    className: "hidden text-right tabular-nums sm:table-cell",
    cell: (e) => countText(e.packageCount),
  },
  {
    label: "Advisories by severity",
    cell: (e) => (
      <>
        <SeverityCounts bySeverity={e.bySeverity} of={e.name} />
        {e.exploitedCount > 0 && (
          <span className="mt-1 block text-critical text-dense">
            {countText(e.exploitedCount)} exploited
          </span>
        )}
      </>
    ),
  },
  {
    label: "Newest",
    className: "hidden text-text-secondary lg:table-cell",
    cell: (e) => <RelativeTime iso={e.newestAt?.toISOString() ?? null} />,
  },
];

/**
 * `/ecosystems`: every package ecosystem the Advisories name (npm, PyPI, Maven
 * and so on), most Advisories first, for a developer who thinks in packages
 * rather than Products.
 */
export function EcosystemsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/ecosystems"]);
  const { q = "" } = route.useSearch();
  const ecosystems = useEcosystems();
  const items = ecosystems.data?.items;
  return (
    <>
      <PageHero
        eyebrow="Catalogue"
        title="Package ecosystems"
        description="Advisories that name a package in a registry such as npm, PyPI or Maven. This counts every stored advisory, not only those for products in the catalog."
        actions={<HeroExternalLink href="https://osv.dev/">About OSV</HeroExternalLink>}
        stats={[
          { label: "Ecosystems", value: countText(items?.length) },
          {
            label: "Packages tracked",
            value: countText(items?.reduce((sum, e) => sum + e.packageCount, 0)),
          },
        ]}
        art={<HeroArt glyph="package" />}
      >
        <ListSearchBox label="Filter ecosystems by name or language" />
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
            <PagedRows items={shown} label="Ecosystems">
              {(rows) => (
                <DataTable
                  caption="Package ecosystems, most advisories first"
                  columns={COLUMNS}
                  rows={rows}
                  rowKey={(e) => e.name}
                />
              )}
            </PagedRows>
          );
        }}
      </QueryState>
    </>
  );
}
