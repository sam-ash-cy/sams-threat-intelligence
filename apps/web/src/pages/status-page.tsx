import type { SourceListResponse } from "@sti/core";
import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { useSources } from "../api/api-queries.ts";
import { ExternalLink } from "../ui/external-link.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SectionHeading } from "../ui/section-heading.tsx";

type Source = SourceListResponse["items"][number];

const route = getRouteApi("/status");

/** Above this many data sources the list gets a filter (ADR-0059). */
const MOST_UNFILTERED = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

/** By the data each gives. A feed Source's ID starts `feed:`; its posts become Bulletins. */
const GROUPS: readonly { title: string; has: (s: Source) => boolean }[] = [
  { title: "Vulnerability data", has: (s) => s.reportsAdvisories },
  {
    title: "Scores and reference data",
    has: (s) => !s.reportsAdvisories && !s.id.startsWith("feed:"),
  },
  { title: "News feeds", has: (s) => !s.reportsAdvisories && s.id.startsWith("feed:") },
];

export type Health = "working" | "late" | "failing" | "failing-long" | "needs-key" | "never";

/** Shape, word and colour, so health never rests on colour alone (ADR-0016). */
const HEALTH_LOOK: Record<Health, { shape: string; label: string; tone: string }> = {
  working: { shape: "●", label: "Working", tone: "text-text-secondary" },
  late: { shape: "◆", label: "Late", tone: "text-medium" },
  failing: { shape: "▲", label: "Failing", tone: "text-critical" },
  "failing-long": { shape: "▲", label: "Failing for over a day", tone: "text-critical" },
  "needs-key": { shape: "○", label: "Needs a key", tone: "text-text-secondary" },
  never: { shape: "–", label: "Not synced yet", tone: "text-text-secondary" },
};

/**
 * One data source's health, by the rule `/health/sync` alerts on (ADR-0055):
 * failing over a day counts most, then failing, then late (behind its interval).
 */
export function sourceHealth(s: Source, now = Date.now()): Health {
  if (s.status === "failing") {
    return s.failingSince !== null && now - s.failingSince.getTime() > DAY_MS
      ? "failing-long"
      : "failing";
  }
  if (s.status === "needs-key") return "needs-key";
  if (s.status === null || s.lastSuccessAt === null) return "never";
  return s.behind ? "late" : "working";
}

const PLAIN: Record<string, string> = {
  full: "yes, in full",
  "link-only": "as a link only",
  "summary-only": "as a summary only",
  none: "no",
  yes: "yes",
  no: "no",
  unknown: "not confirmed",
  attribution: "yes, with credit",
};
const plain = (value: string) => PLAIN[value] ?? value.replaceAll("-", " ");

/**
 * `/status`: every data source with its last Sync, health and terms, for
 * anyone checking how fresh the data is or whether they may reuse it
 * (ADR-0014, ADR-0043, ADR-0059). Error text stays on the Admin page.
 */
export function StatusPage() {
  usePageTitle(FIXED_PAGE_TITLES["/status"]);
  const sources = useSources();
  const { q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Data sources and status">
        <p className="max-w-prose">
          Every source this site reads, when it last synced and whether it is working. Open a
          source's terms to see what may be reused.
        </p>
      </PageHeader>
      <QueryState query={sources} what="the data sources" loading={<SkeletonRows count={6} />}>
        {(data) => (
          <SourceDirectory
            data={data}
            filter={q}
            onFilterChange={(next) => navigate({ search: { q: next || undefined }, replace: true })}
          />
        )}
      </QueryState>
    </div>
  );
}

function OverallLine({ data }: { data: SourceListResponse }) {
  const counts = new Map<Health, number>();
  for (const s of data.items) {
    if (s.terms === null) continue;
    const h = sourceHealth(s);
    counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  const parts = (["working", "late", "failing", "failing-long", "needs-key", "never"] as const)
    .filter((h) => counts.has(h))
    .map((h) => `${counts.get(h)} ${HEALTH_LOOK[h].label.toLowerCase()}`);
  return (
    <div className="space-y-1 border-border border-l-4 pl-3">
      <p className="font-semibold text-heading">
        {data.healthy
          ? data.freshness === "current"
            ? "All data is up to date."
            : "Data is mostly up to date."
          : "Some data is out of date."}
      </p>
      <p className="text-text-secondary">
        {data.sourcesBehind > 0 &&
          `${data.sourcesBehind} ${data.sourcesBehind === 1 ? "source is" : "sources are"} late. `}
        {parts.join(", ")}.
      </p>
    </div>
  );
}

function SourceDirectory({
  data,
  filter,
  onFilterChange,
}: {
  data: SourceListResponse;
  filter: string;
  onFilterChange: (next: string) => void;
}) {
  const sources = data.items.filter((s) => s.terms !== null);
  if (sources.length === 0) return <EmptyState>No data sources are set up yet.</EmptyState>;
  const wanted = filter.trim().toLowerCase();
  const shown = sources.filter((s) =>
    `${s.attribution?.name} ${s.terms?.credit}`.toLowerCase().includes(wanted),
  );
  return (
    <>
      <OverallLine data={data} />
      {sources.length > MOST_UNFILTERED && (
        <SearchInput
          aria-label="Filter data sources"
          placeholder="Filter data sources by name"
          value={filter}
          onChange={(event) => onFilterChange(event.target.value)}
          className="max-w-sm"
        />
      )}
      {/* Always mounted, so a screen reader hears the count change (WCAG 4.1.3). */}
      <p role="status" className="sr-only">
        {wanted && `Data sources matching the filter: ${shown.length}`}
      </p>
      {shown.length === 0 && <EmptyState>No data source matches “{filter.trim()}”.</EmptyState>}
      {GROUPS.map(({ title, has }) => {
        const members = shown.filter(has);
        if (members.length === 0) return null;
        return (
          <section key={title} aria-label={title} className="space-y-2">
            <SectionHeading>
              {title} <span className="font-normal text-text-secondary">({members.length})</span>
            </SectionHeading>
            <ul className="divide-y divide-border border-border border-y">
              {members.map((s) => (
                <SourceRow key={s.id} source={s} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** One data source: name, health, last Sync, then its terms folded away. */
function SourceRow({ source: s }: { source: Source }) {
  const look = HEALTH_LOOK[sourceHealth(s)];
  const terms = s.terms;
  if (terms === null) return null;
  return (
    <li className="grid gap-x-4 gap-y-1 py-3 md:grid-cols-[minmax(0,1fr)_12rem_12rem]">
      <div className="min-w-0 font-medium">
        <ExternalLink href={s.attribution?.homepage ?? ""}>{s.attribution?.name}</ExternalLink>
      </div>
      <p className="flex items-center gap-1.5">
        <span aria-hidden="true" className={look.tone}>
          {look.shape}
        </span>
        {look.label}
        {s.syncing && <span className="text-text-secondary">, syncing now</span>}
      </p>
      <p className="text-text-secondary">
        {s.lastSuccessAt === null ? (
          "Never synced"
        ) : (
          <>
            Synced <RelativeTime iso={s.lastSuccessAt.toISOString()} />
          </>
        )}
      </p>
      <details className="md:col-span-3">
        <summary className="inline-flex min-h-target cursor-pointer items-center text-accent">
          Terms and credit
        </summary>
        <div className="space-y-2 pb-1 text-dense">
          <p>{terms.credit}</p>
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
            <dt className="text-text-secondary">Terms</dt>
            <dd>
              <ExternalLink href={s.attribution?.termsUrl ?? ""}>Terms of use</ExternalLink>,{" "}
              {terms.review === "reviewed" ? "reviewed" : "not yet reviewed"} on {terms.reviewedAt}
            </dd>
            <dt className="text-text-secondary">Licence</dt>
            <dd>
              {s.attribution?.licence == null ? (
                "Not recorded, see the terms"
              ) : s.attribution.licenceUrl !== null ? (
                <ExternalLink href={s.attribution.licenceUrl}>{s.attribution.licence}</ExternalLink>
              ) : (
                s.attribution.licence
              )}
            </dd>
            <dt className="text-text-secondary">Shown here</dt>
            <dd>{plain(terms.display)}</dd>
            <dt className="text-text-secondary">Reuse allowed</dt>
            <dd>{plain(terms.redistribute)}</dd>
            <dt className="text-text-secondary">Commercial use</dt>
            <dd>{plain(terms.commercial)}</dd>
            {s.syncIntervalMinutes !== null && (
              <>
                <dt className="text-text-secondary">Checked</dt>
                <dd>every {intervalText(s.syncIntervalMinutes)}</dd>
              </>
            )}
          </dl>
          {s.attribution?.notice && <p>{s.attribution.notice}</p>}
          {terms.caveats && <p>Limits: {terms.caveats}</p>}
        </div>
      </details>
    </li>
  );
}

function intervalText(minutes: number): string {
  if (minutes % 1440 === 0) return minutes === 1440 ? "day" : `${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? "hour" : `${minutes / 60} hours`;
  return `${minutes} minutes`;
}
