import type { Route, SourceListResponse } from "@sti/core";
import { FIXED_PAGE_TITLES } from "@sti/core";
import { useState } from "react";
import { useSources } from "../api/api-queries.ts";
import { Card } from "../ui/card.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SectionHeading } from "../ui/section-heading.tsx";
import { SourceStatus } from "../ui/source-status.tsx";

/** Above this many Sources the directory gets a filter (ADR-0059). */
const MOST_UNFILTERED = 20;

type Source = SourceListResponse["items"][number];

const ROUTE_LABELS: Record<Route, string> = {
  aggregator: "Aggregator API",
  feed: "Feed",
  keyed: "Keyed API",
  scrape: "Scrape",
  dataset: "Reference dataset",
};

/** By the data each gives. A feed Source's ID starts `feed:`; its posts become Bulletins. */
const GROUPS: readonly { title: string; has: (s: Source) => boolean }[] = [
  { title: "Advisory Sources", has: (s) => s.reportsAdvisories },
  {
    title: "Enrichment and reference Sources",
    has: (s) => !s.reportsAdvisories && !s.id.startsWith("feed:"),
  },
  { title: "Feeds (Bulletins)", has: (s) => !s.reportsAdvisories && s.id.startsWith("feed:") },
];

/** `/about`: the method, then every Source with its terms (ADR-0014, ADR-0043, ADR-0059). */
export function AboutPage() {
  usePageTitle(FIXED_PAGE_TITLES["/about"]);
  const sources = useSources();
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="About and sources">
        <p>
          This site collects published vulnerability information for a curated Catalog of Products,
          such as PHP and WordPress, and groups it by Category. Each Advisory is merged from every
          Source that describes it, and lists those Sources.
        </p>
        <p>No account is needed. What you Follow is kept in your own browser only.</p>
      </PageHeader>
      <PageSection title="How matching works">
        <p>
          An Advisory is linked to a Product by an <strong>exact</strong> Match when a Source names
          the Product's package, CPE, WordPress slug or GitHub repository; by a{" "}
          <strong>name</strong> Match when it names the vendor and product as written in CVE
          records; and by a <strong>possible</strong> Match when only a keyword fits. Possible
          Matches are hidden unless you ask for them.
        </p>
      </PageSection>
      <PageSection title="Coverage">
        <p>
          Coverage says which Sources are currently able to report on a Product. A Product with no
          working Source is shown as not covered, so an empty list there does not mean it has no
          vulnerabilities.
        </p>
      </PageSection>
      <section id="sources" className="scroll-mt-16 space-y-3">
        <SectionHeading>Sources and their terms</SectionHeading>
        <QueryState query={sources} what="the Sources" loading={<SkeletonRows count={4} />}>
          {({ items }) => <SourceDirectory sources={items.filter((s) => s.terms !== null)} />}
        </QueryState>
      </section>
      <PageSection title="NVD notice">
        <p>This product uses the NVD API but is not endorsed or certified by the NVD.</p>
      </PageSection>
    </div>
  );
}

function SourceDirectory({ sources }: { sources: readonly Source[] }) {
  const [filter, setFilter] = useState("");
  if (sources.length === 0) return <EmptyState>No Sources are set up yet.</EmptyState>;
  const wanted = filter.trim().toLowerCase();
  const shown = sources.filter((s) =>
    `${s.attribution?.name} ${s.id} ${s.terms?.credit}`.toLowerCase().includes(wanted),
  );
  return (
    <>
      {sources.length > MOST_UNFILTERED && (
        <SearchInput
          aria-label="Filter Sources"
          placeholder="Filter Sources"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      {/* Always mounted, so a screen reader hears the count change (WCAG 4.1.3). */}
      <p role="status" className="sr-only">
        {wanted && `Sources matching the filter: ${shown.length}`}
      </p>
      {shown.length === 0 && <EmptyState>No Source matches “{filter.trim()}”.</EmptyState>}
      {GROUPS.map(({ title, has }) => {
        const members = shown.filter(has);
        if (members.length === 0) return null;
        return (
          <section key={title} aria-label={title}>
            <SectionHeading level={3}>{title}</SectionHeading>
            <ul className="space-y-3">
              {members.map((s) => (
                <SourceEntry key={s.id} source={s} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** One Source: only what our own definition and its Syncs say; what we do not know is said so. */
function SourceEntry({ source: s }: { source: Source }) {
  const terms = s.terms;
  if (terms === null) return null;
  return (
    <Card as="li" variant="compact">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <ExternalLink href={s.attribution?.homepage ?? ""}>{s.attribution?.name}</ExternalLink>
        <SourceStatus status={s.status} />
      </p>
      <p className="text-text-secondary text-xs">
        Route: {ROUTE_LABELS[s.route]} ·{" "}
        {s.lastSuccessAt === null ? (
          <span>Never synced</span>
        ) : (
          <>
            Last synced <RelativeTime iso={s.lastSuccessAt.toISOString()} />
          </>
        )}
        {s.behind && <strong className="text-text"> · Behind</strong>}
      </p>
      <p>{terms.credit}</p>
      <p className="text-text-secondary">
        <ExternalLink href={s.attribution?.termsUrl ?? ""}>Terms of use</ExternalLink> · Licence:{" "}
        {s.attribution?.licence == null ? (
          "not recorded, see the terms"
        ) : s.attribution.licenceUrl !== null ? (
          <ExternalLink href={s.attribution.licenceUrl}>{s.attribution.licence}</ExternalLink>
        ) : (
          s.attribution.licence
        )}
      </p>
      <p className="text-text-secondary text-xs">
        Terms: {terms.review === "reviewed" ? "reviewed" : "needs review"} on {terms.reviewedAt} ·
        Redistribution: {terms.redistribute.replace("-", " ")} · Commercial use:{" "}
        {terms.commercial.replace("-", " ")} · Stored: {terms.store.replace("-", " ")} · Shown:{" "}
        {terms.display.replace("-", " ")}
      </p>
      {s.attribution?.notice && <p className="text-xs">{s.attribution.notice}</p>}
      {terms.caveats && <p className="text-xs">Limits: {terms.caveats}</p>}
    </Card>
  );
}
