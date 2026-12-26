import type { SourceListResponse } from "@sti/core";
import { FIXED_PAGE_TITLES, NVD_NOTICE } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { useSources } from "../api/api-queries.ts";
import { Card } from "../ui/card.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { SegmentedControl } from "../ui/filter-panel.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SectionHeading } from "../ui/section-heading.tsx";

type Source = SourceListResponse["items"][number];

const route = getRouteApi("/status");

/** Above this many data sources the list gets a filter. */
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

/** Shape, word and colour, so health never rests on colour alone. */
const HEALTH_LOOK: Record<Health, { shape: string; label: string; tone: string }> = {
  working: { shape: "●", label: "Working", tone: "text-text-secondary" },
  late: { shape: "◆", label: "Late", tone: "text-medium" },
  failing: { shape: "▲", label: "Failing", tone: "text-critical" },
  "failing-long": { shape: "▲", label: "Failing for over a day", tone: "text-critical" },
  "needs-key": { shape: "○", label: "Needs a key", tone: "text-text-secondary" },
  never: { shape: "–", label: "Not synced yet", tone: "text-text-secondary" },
};

/**
 * One data source's health, by the rule `/health/sync` alerts on:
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

const isProblem = (s: Source) => sourceHealth(s) !== "working";

/**
 * `/status`: every data source with its last Sync, health and terms, for
 * anyone checking how fresh the data is or whether they may reuse it.
 * Error text stays on the Admin page.
 */
export function StatusPage() {
  usePageTitle(FIXED_PAGE_TITLES["/status"]);
  const sources = useSources();
  const { q = "", show } = route.useSearch();
  const navigate = route.useNavigate();
  const listed = sources.data?.items.filter((s) => s.terms !== null) ?? [];
  const working = listed.filter((s) => !isProblem(s)).length;
  const count = (healths: Health[]) =>
    sources.data ? listed.filter((s) => healths.includes(sourceHealth(s))).length : "–";
  const lastUpdate = listed
    .map((s) => s.lastSuccessAt)
    .filter((d) => d !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  const stats: HeroStat[] = [
    { label: "Working", value: count(["working"]), tone: "green" },
    { label: "Failing", value: count(["failing", "failing-long"]), tone: "red" },
    { label: "Needs a key", value: count(["needs-key"]), tone: "amber" },
    {
      label: "Last update",
      value: lastUpdate ? <RelativeTime iso={lastUpdate.toISOString()} /> : "–",
    },
  ];
  return (
    <>
      <PageHero
        eyebrow="Data sources and status"
        title={
          sources.data
            ? `${working} of ${listed.length} data sources up to date.`
            : "Data sources and status"
        }
        art={<HeroArt glyph="gear" />}
        description={
          <p className="max-w-prose">
            Every source this site reads, when it last synced and whether it is working. Open a
            source's terms to see what may be reused.
          </p>
        }
        stats={stats}
      >
        <fieldset className="max-w-xs">
          <legend className="sr-only">Show</legend>
          <SegmentedControl
            value={show ?? "all"}
            options={[
              { value: "all", label: "All" },
              {
                value: "problems",
                label: "Problems",
                name: "Problems: only sources with a problem",
              },
            ]}
            onChange={(next) =>
              navigate({
                search: (prev) => ({ ...prev, show: next === "all" ? undefined : next }),
                replace: true,
              })
            }
          />
        </fieldset>
      </PageHero>
      <QueryState query={sources} what="the data sources" loading={<SkeletonRows count={6} />}>
        {(data) => (
          <SourceDirectory
            data={data}
            filter={q}
            problemsOnly={show === "problems"}
            onFilterChange={(next) =>
              navigate({ search: (prev) => ({ ...prev, q: next || undefined }), replace: true })
            }
          />
        )}
      </QueryState>
    </>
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
    <div className="space-y-1">
      <p className="font-semibold text-heading">
        {data.healthy
          ? data.freshness === "current" && !data.items.some((s) => s.behind)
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

/** A red-edged card per failing source, above the tables, so it is seen first. */
function FailingSources({ sources }: { sources: Source[] }) {
  const failing = sources.filter((s) => s.status === "failing");
  if (failing.length === 0) return null;
  return (
    <Card as="section" aria-label="Failing data sources" className="border-l-4 border-l-critical">
      <h2 className="font-semibold text-heading">
        {failing.length === 1
          ? "1 data source is failing"
          : `${failing.length} data sources are failing`}
      </h2>
      <ul className="mt-2 space-y-1 text-text-secondary">
        {failing.map((s) => (
          <li key={s.id}>
            <span className="font-medium text-text">{s.attribution?.name}</span>
            {s.failingSince !== null && (
              <>
                , failing since <RelativeTime iso={s.failingSince.toISOString()} />
              </>
            )}
            {s.lastSuccessAt !== null && (
              <>
                ; the data shown is from <RelativeTime iso={s.lastSuccessAt.toISOString()} />
              </>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function SourceDirectory({
  data,
  filter,
  problemsOnly,
  onFilterChange,
}: {
  data: SourceListResponse;
  filter: string;
  problemsOnly: boolean;
  onFilterChange: (next: string) => void;
}) {
  const sources = data.items.filter((s) => s.terms !== null);
  if (sources.length === 0) return <EmptyState>No data sources are set up yet.</EmptyState>;
  const wanted = filter.trim().toLowerCase();
  const shown = sources.filter(
    (s) =>
      `${s.attribution?.name} ${s.terms?.credit}`.toLowerCase().includes(wanted) &&
      (!problemsOnly || isProblem(s)),
  );
  return (
    <div className="space-y-6">
      <OverallLine data={data} />
      <FailingSources sources={sources} />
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
        {(wanted || problemsOnly) && `Data sources matching the filter: ${shown.length}`}
      </p>
      {shown.length === 0 && (
        <EmptyState>
          {wanted ? `No data source matches “${filter.trim()}”.` : "Every data source is working."}
        </EmptyState>
      )}
      {GROUPS.map(({ title, has }) => {
        const members = shown.filter(has);
        if (members.length === 0) return null;
        return (
          <section key={title} aria-label={title} className="space-y-2">
            <SectionHeading>
              {title} <span className="font-normal text-text-secondary">({members.length})</span>
            </SectionHeading>
            <div className="overflow-x-auto rounded-card border border-hairline bg-surface">
              <table className="w-full min-w-[56rem] text-left text-dense">
                <thead className="border-hairline border-b text-text-secondary">
                  <tr>
                    {[
                      "Source",
                      "Status",
                      "Checked",
                      "Last success",
                      "Licence",
                      "Reuse",
                      "Commercial",
                      "Terms",
                    ].map((h) => (
                      <th key={h} scope="col" className="px-3 py-2 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {members.map((s) => (
                    <SourceRow key={s.id} source={s} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** One data source: name, health, schedule, last Sync, licence and reuse, then its terms folded away. */
function SourceRow({ source: s }: { source: Source }) {
  const look = HEALTH_LOOK[sourceHealth(s)];
  const terms = s.terms;
  if (terms === null) return null;
  return (
    <tr className="align-top">
      <th scope="row" className="px-3 py-2 font-medium">
        <ExternalLink href={s.attribution?.homepage ?? ""}>{s.attribution?.name}</ExternalLink>
      </th>
      <td className="px-3 py-2">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className={look.tone}>
            {look.shape}
          </span>
          {look.label}
        </span>
        {s.syncing && <span className="text-text-secondary">Syncing now</span>}
      </td>
      <td className="px-3 py-2 text-text-secondary">
        {s.syncIntervalMinutes === null ? "–" : `Every ${intervalText(s.syncIntervalMinutes)}`}
      </td>
      <td className="px-3 py-2 text-text-secondary">
        {s.lastSuccessAt === null ? (
          "Never synced"
        ) : (
          <RelativeTime iso={s.lastSuccessAt.toISOString()} />
        )}
      </td>
      <td className="px-3 py-2">
        {s.attribution?.licence == null ? (
          "Not recorded, see the terms"
        ) : s.attribution.licenceUrl !== null ? (
          <ExternalLink href={s.attribution.licenceUrl}>{s.attribution.licence}</ExternalLink>
        ) : (
          s.attribution.licence
        )}
      </td>
      <td className="px-3 py-2">{plain(terms.redistribute)}</td>
      <td className="px-3 py-2">{plain(terms.commercial)}</td>
      <td className="px-3 py-2">
        <details>
          <summary className="inline-flex min-h-target cursor-pointer items-center text-accent">
            Terms and credit
          </summary>
          <div className="max-w-xs space-y-2 pb-1">
            <p>{terms.credit}</p>
            <p>
              <ExternalLink href={s.attribution?.termsUrl ?? ""}>Terms of use</ExternalLink>,{" "}
              {terms.review === "reviewed" ? "reviewed" : "not yet reviewed"} on {terms.reviewedAt}
            </p>
            <p>Shown here: {plain(terms.display)}</p>
            {/* The NVD notice is shown once, on /about and /terms. */}
            {s.attribution?.notice && s.attribution.notice !== NVD_NOTICE && (
              <p>{s.attribution.notice}</p>
            )}
            {terms.caveats && <p>Limits: {terms.caveats}</p>}
          </div>
        </details>
      </td>
    </tr>
  );
}

function intervalText(minutes: number): string {
  if (minutes % 1440 === 0) return minutes === 1440 ? "day" : `${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? "hour" : `${minutes / 60} hours`;
  return `${minutes} minutes`;
}
