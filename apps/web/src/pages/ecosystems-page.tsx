import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { useEcosystems } from "../api/api-queries.ts";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const count = new Intl.NumberFormat("en");

/**
 * `/ecosystems`: every package ecosystem the Advisories name (npm, PyPI, Maven
 * and so on), most Advisories first, for a developer who thinks in packages
 * rather than Products.
 */
export function EcosystemsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/ecosystems"]);
  const ecosystems = useEcosystems();
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Package ecosystems">
        <p className="max-w-prose text-text-secondary">
          Advisories that name a package in a registry such as npm, PyPI or Maven. This counts every
          stored advisory, not only those for products in the catalog.
        </p>
      </PageHeader>
      <QueryState query={ecosystems} what="the ecosystems" loading={<SkeletonRows />}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>
              No advisory names a package yet. They appear after the OSV and GitHub data sources
              sync.
            </EmptyState>
          ) : (
            <table className="w-full text-left">
              <caption className="sr-only">Package ecosystems, most advisories first</caption>
              <thead className="border-border border-b text-dense text-text-secondary">
                <tr>
                  <th scope="col" className="py-2 font-normal">
                    Ecosystem
                  </th>
                  <th scope="col" className="py-2 text-right font-normal">
                    Advisories
                  </th>
                  <th scope="col" className="py-2 pl-4 text-right font-normal">
                    Exploited
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {items.map((e) => (
                  <tr key={e.name}>
                    <th scope="row" className="py-2 font-medium">
                      <Link
                        to="/ecosystems/$name"
                        params={{ name: e.name }}
                        className="inline-flex min-h-target items-center text-accent underline-offset-2 hover:underline"
                      >
                        {e.name}
                      </Link>
                    </th>
                    <td className="py-2 text-right tabular-nums">
                      {count.format(e.advisoryCount)}
                    </td>
                    <td className="py-2 pl-4 text-right tabular-nums">
                      {e.exploitedCount === 0 ? (
                        <span className="text-text-secondary">0</span>
                      ) : (
                        count.format(e.exploitedCount)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </QueryState>
    </div>
  );
}
