import { ecosystemPageTitle, osvEcosystemNameSchema } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/ecosystems/$name");

/**
 * `/ecosystems/:name`: every Advisory naming a package in this ecosystem,
 * newest first, with the shared filters in the URL (ADR-0041).
 */
export function EcosystemPage() {
  const { name } = route.useParams();
  // A name OSV does not spell this way is no ecosystem; the server says 404 too.
  if (!osvEcosystemNameSchema.safeParse(name).success)
    return <NotFoundPage what="package ecosystem" />;
  return <EcosystemAdvisories name={name} />;
}

function EcosystemAdvisories({ name }: { name: string }) {
  const filters = route.useSearch();
  const navigate = route.useNavigate();
  usePageTitle(ecosystemPageTitle(name));
  const params = advisoryListParams(filters);
  params.set("ecosystem", name);
  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[{ label: "Package ecosystems", link: { to: "/ecosystems" } }, { label: name }]}
      />
      <PageHeader title={ecosystemPageTitle(name)}>
        <p className="max-w-prose text-text-secondary">
          Advisories that name a {name} package, newest first, including packages that are not in
          the catalog.
        </p>
      </PageHeader>
      <FilteredAdvisoryList
        filters={filters}
        onChange={(next) => navigate({ search: next })}
        params={params}
        empty={`No ${name} advisories match these filters.`}
      />
    </div>
  );
}
