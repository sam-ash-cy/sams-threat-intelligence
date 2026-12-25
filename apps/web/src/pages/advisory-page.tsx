import { type AdvisoryPageResponse, describeStatedVersions, type ReferenceType } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useAdvisory, useAdvisorySourceRecords } from "../api/api-queries.ts";
import { SEVERITY_LABELS } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { ExploitedTag } from "../ui/advisory-tags.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Card } from "../ui/card.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState, SkeletonPage, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SectionHeading } from "../ui/section-heading.tsx";
import { SeverityScore } from "../ui/severity-score.tsx";
import { VendorFixPanel } from "../ui/vendor-fix-panel.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/advisories/$id");
const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? "unknown";

/** `/advisories/:id`: one Advisory; any Alias moves the URL to its display ID. */
export function AdvisoryPage() {
  const { id } = route.useParams();
  const navigate = route.useNavigate();
  const advisory = useAdvisory(id);
  const a = advisory.data;
  usePageTitle(a && (a.title === a.id ? a.id : `${a.id}: ${a.title}`));
  const displayId = advisory.data?.id;

  useEffect(() => {
    if (displayId && displayId !== id) {
      void navigate({ params: { id: displayId }, replace: true });
    }
  }, [displayId, id, navigate]);

  return (
    <QueryState
      query={advisory}
      what="this Advisory"
      loading={<SkeletonPage count={6} />}
      notFound={<NotFoundPage what="Advisory" />}
    >
      {(a) => <AdvisoryDetails advisory={a} />}
    </QueryState>
  );
}

/** The order references are grouped in on the page. */
const REFERENCE_GROUPS: readonly { type: ReferenceType; label: string }[] = [
  { type: "advisory", label: "Advisory" },
  { type: "patch", label: "Patch" },
  { type: "exploit", label: "Exploit" },
  { type: "other", label: "Other" },
];

const TIER_WORDS = {
  exact: "exact match",
  name: "matched by name",
  possible: "possible match",
} as const;

/** Fixed versions shown in the answer block before "and N more". */
const FIXES_SHOWN = 4;

/**
 * The page: an answer block first (how bad, exploited, fixed, what it
 * affects), then the versions each Source states, the description, vendor
 * fixes, weaknesses, news, references, Sources, timeline and raw records.
 */
function AdvisoryDetails({ advisory: a }: { advisory: AdvisoryPageResponse }) {
  const first = a.products[0];
  const timeline = [
    { label: "Published", at: a.publishedAt },
    { label: "First seen here", at: a.firstSeenAt },
    { label: "Updated", at: a.modifiedAt },
    { label: "Added to CISA KEV", at: a.exploitedAt },
  ]
    .filter((e): e is { label: string; at: Date } => e.at !== null)
    .sort((x, y) => x.at.getTime() - y.at.getTime());
  const sourceNames = new Map(a.sources.map((s) => [s.sourceId, s.attribution?.name]));
  const sourceName = (id: string) => sourceNames.get(id) ?? id;
  const versions = a.affected.map((item) => ({
    ...item,
    stated: describeStatedVersions(item.sourceId, item.versions, Number.POSITIVE_INFINITY),
  }));

  return (
    <article className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Advisories", link: { to: "/" } },
          first && {
            label: first.name,
            link: { to: "/products/$slug", params: { slug: first.slug } },
          },
          { label: a.id, mono: true },
        ]}
      />
      <PageHeader title={a.title}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-text-secondary">
          <ul aria-label="Aliases" className="flex flex-wrap items-center gap-2 font-mono">
            {a.aliases.map((alias) => (
              <li key={alias.id}>{alias.id}</li>
            ))}
            <li>
              <CopyButton text={a.aliases.map((alias) => alias.id).join(" ")} />
            </li>
          </ul>
          <span>Published {day(a.publishedAt)}</span>
          <span>Updated {day(a.modifiedAt)}</span>
        </div>
      </PageHeader>

      <AnswerBlock advisory={a} versions={versions} sourceName={sourceName} />
      <StatedVersionsTable versions={versions} sourceName={sourceName} />

      <PageSection title="Description">
        {/* Plain text from Sources; React escapes it. */}
        <p className="max-w-prose whitespace-pre-line">
          {a.description || "No description published."}
        </p>
      </PageSection>
      <VendorFixPanel remediations={a.remediations} sourceName={sourceName} />
      <div className="grid gap-6 lg:grid-cols-2">
        <EnrichmentCard advisory={a} sourceName={sourceName} />
        <ExploitPrediction epss={a.epss} />
      </div>
      <PageSection title="News">
        {/* Bulletins naming one of its Aliases, from every feed: its stories gathered. */}
        <BulletinList
          params={new URLSearchParams({ advisory: a.id, limit: "5" })}
          empty="No news item names this advisory yet."
        />
      </PageSection>
      <PageSection title="References">
        {a.references.length === 0 && (
          <p className="text-text-secondary">No references published.</p>
        )}
        {REFERENCE_GROUPS.map(({ type, label }) => {
          const links = a.references.filter((r) => r.type === type);
          if (links.length === 0) return null;
          return (
            <div key={type} className="mb-3 last:mb-0">
              <SectionHeading level={3}>{label}</SectionHeading>
              <ul className="space-y-1">
                {links.map((r) => (
                  <li key={r.url} className="break-all">
                    <ExternalLink href={r.url} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </PageSection>
      <div className="grid gap-6 lg:grid-cols-2">
        <PageSection title="Sources">
          <ul className="space-y-2">
            {a.sources.map((s) => (
              <li key={`${s.sourceId} ${s.externalId}`}>
                {s.recordUrl ? (
                  <ExternalLink href={s.recordUrl}>{sourceName(s.sourceId)}</ExternalLink>
                ) : (
                  <span>{sourceName(s.sourceId)}</span>
                )}
                {s.attribution?.licence && (
                  <span className="text-text-secondary">
                    {" "}
                    (
                    <ExternalLink href={s.attribution.licenceUrl ?? s.attribution.termsUrl}>
                      {s.attribution.licence}
                    </ExternalLink>
                    )
                  </span>
                )}
                {s.attribution?.notice && (
                  <p className="text-dense text-text-secondary">{s.attribution.notice}</p>
                )}
              </li>
            ))}
          </ul>
        </PageSection>
        <PageSection title="Timeline">
          {timeline.length === 0 && <p className="text-text-secondary">No dates published.</p>}
          <ol className="space-y-1">
            {timeline.map((e) => (
              <li key={e.label} className="flex justify-between gap-2">
                <span>{e.label}</span>
                <time dateTime={e.at.toISOString()} className="tabular-nums">
                  {day(e.at)}
                </time>
              </li>
            ))}
          </ol>
        </PageSection>
      </div>
      <RawSourceRecords id={a.id} count={a.sources.length} sourceName={sourceName} />
    </article>
  );
}

type StatedRow = AdvisoryPageResponse["affected"][number] & {
  stated: { affected: string[]; fixed: string[] };
};

/** One term per row, with its value: the visitor's questions answered before any detail. */
function AnswerBlock({
  advisory: a,
  versions,
  sourceName,
}: {
  advisory: AdvisoryPageResponse;
  versions: readonly StatedRow[];
  sourceName: (id: string) => string;
}) {
  const scorer = a.scores.find((s) => s.score === a.cvssScore && s.version === a.cvssVersion);
  const fixes = [...new Set(versions.flatMap((v) => v.stated.fixed))];
  const vendorFix = a.remediations.some((r) => r.kind === "vendor-fix");
  return (
    <Card as="section" aria-labelledby="answer-heading">
      <h2 id="answer-heading" className="sr-only">
        In short
      </h2>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[9rem_1fr]">
        <dt className="text-text-secondary">Severity</dt>
        <dd>
          <span className="inline-flex items-center gap-2">
            <SeverityScore severity={a.severity} score={a.cvssScore} size="medium" />
            <span aria-hidden="true">{SEVERITY_LABELS[a.severity]}</span>
            {a.cvssScore != null && a.cvssVersion && (
              <span className="text-text-secondary">(CVSS {a.cvssVersion})</span>
            )}
          </span>
          {scorer ? (
            <span className="text-text-secondary">
              {" "}
              scored by {sourceName(scorer.sourceId)}
              {scorer.fromCveRecord && " in the CVE record"}
            </span>
          ) : (
            <span className="text-text-secondary"> No Source gave a CVSS score.</span>
          )}
        </dd>
        <dt className="text-text-secondary">Exploited</dt>
        <dd className="space-y-1">
          {a.exploitedAt ? (
            <p>
              <ExploitedTag />{" "}
              <span>
                since{" "}
                <time dateTime={day(a.exploitedAt)} className="tabular-nums">
                  {day(a.exploitedAt)}
                </time>
                , when CISA added it to its list of known exploited vulnerabilities (KEV)
              </span>
            </p>
          ) : (
            <p>
              Not known to be exploited: it is not in CISA's list of known exploited
              vulnerabilities.
              {a.hasExploitReference && " A Source links to exploit code."}
            </p>
          )}
          {a.zeroDay && (
            // Set by the Admin only, with the statement as proof.
            <p>
              <span className="font-medium">Zero-day:</span> exploited before a fix was out, as{" "}
              <ExternalLink href={a.zeroDay.proofUrl}>
                {a.zeroDay.statedBy} stated on {a.zeroDay.statedOn}
              </ExternalLink>
            </p>
          )}
        </dd>
        <dt className="text-text-secondary">Fixed in</dt>
        <dd>
          {fixes.length > 0 ? (
            <>
              <span className="font-mono">{fixes.slice(0, FIXES_SHOWN).join(", ")}</span>
              {fixes.length > FIXES_SHOWN && ` and ${fixes.length - FIXES_SHOWN} more`}
              <span className="text-text-secondary"> (see Versions below)</span>
            </>
          ) : vendorFix ? (
            "No fixed version stated. The vendor gives a fix: see Vendor fixes below."
          ) : (
            "No fixed version stated."
          )}
        </dd>
        <dt className="text-text-secondary">Affects</dt>
        <dd>
          {a.products.length === 0 ? (
            "No product in our catalog is matched."
          ) : (
            <ul className="space-y-1">
              {a.products.map((p) => (
                <li key={p.slug}>
                  <Link
                    to="/products/$slug"
                    params={{ slug: p.slug }}
                    className="text-accent underline underline-offset-2"
                  >
                    {p.name}
                  </Link>{" "}
                  <span className="text-text-secondary">
                    {TIER_WORDS[p.tier]}
                    {p.identifier && (
                      <>
                        {" on "}
                        <span className="font-mono">{p.identifier.label}</span>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </dd>
      </dl>
    </Card>
  );
}

/** Affected and fixed versions exactly as each Source states them, one row per Identifier and Source. */
function StatedVersionsTable({
  versions,
  sourceName,
}: {
  versions: readonly StatedRow[];
  sourceName: (id: string) => string;
}) {
  return (
    <PageSection title="Versions">
      {versions.length === 0 ? (
        <p className="text-text-secondary">No Source published version ranges.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-left text-dense">
            <thead className="text-text-secondary">
              <tr className="border-hairline border-b">
                <th scope="col" className="py-2 pr-4 font-normal">
                  Package or product
                </th>
                <th scope="col" className="py-2 pr-4 font-normal">
                  Affected
                </th>
                <th scope="col" className="py-2 pr-4 font-normal">
                  Fixed in
                </th>
                <th scope="col" className="py-2 font-normal">
                  Stated by
                </th>
              </tr>
            </thead>
            <tbody>
              {versions.map((item) => (
                <tr key={`${item.sourceId} ${item.label}`} className="border-hairline border-b">
                  <td className="break-all py-2 pr-4 align-top font-mono">{item.label}</td>
                  <td className="py-2 pr-4 align-top font-mono">
                    {item.stated.affected.join(", ") || (
                      <span className="font-sans text-text-secondary">Not stated</span>
                    )}
                  </td>
                  <td className="py-2 pr-4 align-top font-mono">
                    {item.stated.fixed.join(", ") || (
                      <span className="font-sans text-text-secondary">No fix stated</span>
                    )}
                  </td>
                  <td className="py-2 align-top">{sourceName(item.sourceId)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageSection>
  );
}

/** One decimal, never rounded to a certainty (0.0% or 100.0%) that the number is not. */
function percent(share: number) {
  if (share > 0 && share < 0.001) return "<0.1%";
  if (share < 1 && share > 0.999) return ">99.9%";
  return `${(share * 100).toFixed(1)}%`;
}

/** A probability estimate, kept apart from severity and Exploited. */
function ExploitPrediction({ epss }: { epss: AdvisoryPageResponse["epss"] }) {
  return (
    <PageSection title="Likelihood of exploitation (estimate)">
      {epss === null ? (
        <p className="text-text-secondary">No data.</p>
      ) : (
        <>
          <p>
            <span className="font-semibold tabular-nums">{percent(epss.score)}</span> estimated
            chance of exploitation in the next 30 days.
          </p>
          <p>Percentile: {percent(epss.percentile)} of scored CVEs are at or below this.</p>
          <p className="text-dense text-text-secondary">
            A model's estimate (EPSS), not a fact from a Source. Scored {epss.scoreDate}, model{" "}
            {epss.modelVersion}. Source:{" "}
            <ExternalLink href="https://www.first.org/epss/">FIRST EPSS</ExternalLink>
          </p>
        </>
      )}
    </PageSection>
  );
}

const yesNo = (value: boolean | null) => (value === null ? "no data" : value ? "yes" : "no");

/**
 * Weaknesses, vector, CISA's SSVC and KEV's ransomware flag, each under its
 * own label; a missing value says "no data", never zero.
 */
function EnrichmentCard({
  advisory: a,
  sourceName,
}: {
  advisory: AdvisoryPageResponse;
  sourceName: (id: string) => string;
}) {
  return (
    <PageSection title="Weaknesses and exploitation">
      <dl className="space-y-2">
        <div>
          <dt className="text-text-secondary">Weaknesses (CWE)</dt>
          <dd>
            {a.weaknesses.length === 0 ? (
              "No data"
            ) : (
              <ul className="space-y-1">
                {a.weaknesses.map((w) => (
                  <li key={w.cweId}>
                    <ExternalLink
                      href={`https://cwe.mitre.org/data/definitions/${w.cweId.slice(4)}.html`}
                    >
                      {w.cweId}
                    </ExternalLink>
                    {w.name !== null && ` ${w.name}`}{" "}
                    <span className="text-dense text-text-secondary">
                      from{" "}
                      {[
                        ...w.sources.map(sourceName),
                        ...(w.fromCisaAdp ? ["CISA Vulnrichment"] : []),
                      ].join(", ")}
                    </span>
                    <AttackPatterns patterns={w.attackPatterns} />
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-text-secondary">CVSS vector</dt>
          <dd className="break-all font-mono text-dense">{a.cvssVector ?? "No data"}</dd>
        </div>
        <div>
          <dt className="text-text-secondary">CISA SSVC</dt>
          <dd>
            {a.ssvc === null ? (
              "No data"
            ) : (
              <ul>
                <li>Exploitation: {a.ssvc.exploitation ?? "no data"}</li>
                <li>Automatable: {yesNo(a.ssvc.automatable)}</li>
                <li>Technical impact: {a.ssvc.technicalImpact ?? "no data"}</li>
                {a.ssvc.assessedAt && (
                  <li className="text-text-secondary">Assessed {day(a.ssvc.assessedAt)}</li>
                )}
              </ul>
            )}
          </dd>
        </div>
        {a.exploitedAt && (
          <div>
            <dt className="text-text-secondary">Known ransomware use (CISA KEV)</dt>
            <dd>
              {a.knownRansomwareUse === null
                ? "No data"
                : a.knownRansomwareUse
                  ? "Known"
                  : "Unknown"}
            </dd>
          </div>
        )}
      </dl>
    </PageSection>
  );
}

/** The CAPEC attack patterns MITRE relates to one CWE, folded: a broad CWE has dozens. */
function AttackPatterns({
  patterns,
}: {
  patterns: AdvisoryPageResponse["weaknesses"][number]["attackPatterns"];
}) {
  if (patterns.length === 0) return null;
  return (
    <details className="text-dense">
      <summary className="cursor-pointer text-text-secondary">
        {patterns.length} CAPEC attack {patterns.length === 1 ? "pattern" : "patterns"}
      </summary>
      <ul className="mt-1 space-y-1">
        {patterns.map((c) => (
          <li key={c.capecId}>
            <ExternalLink
              href={`https://capec.mitre.org/data/definitions/${c.capecId.slice(6)}.html`}
            >
              {c.capecId}
            </ExternalLink>{" "}
            {c.name}
          </li>
        ))}
      </ul>
    </details>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy IDs"
      onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true))}
      className="inline-flex min-h-target items-center gap-1 rounded-control px-1 hover:bg-hairline"
    >
      <Copy size={16} aria-hidden="true" />
      {copied && <span role="status">Copied</span>}
    </button>
  );
}

/** Collapsed until opened, then loads the raw records and shows them as escaped text. */
function RawSourceRecords({
  id,
  count,
  sourceName,
}: {
  id: string;
  count: number;
  sourceName: (id: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const records = useAdvisorySourceRecords(id, open);
  return (
    <details
      className="border-hairline border-t pt-4"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="cursor-pointer">Raw source records ({count})</summary>
      {open && (
        <QueryState query={records} what="the raw records" loading={<SkeletonRows count={2} />}>
          {({ items }) =>
            items.length === 0 ? (
              <EmptyState>No raw records are stored for this Advisory.</EmptyState>
            ) : (
              items.map((r) => (
                <section key={`${r.sourceId} ${r.externalId}`} className="mt-3">
                  <h3 className="text-dense">
                    {sourceName(r.sourceId)} record{" "}
                    <span className="font-mono">{r.externalId}</span>
                  </h3>
                  <pre className="mt-1 max-h-96 overflow-auto rounded-control bg-page p-2 font-mono text-dense">
                    {JSON.stringify(r.payload, null, 2)}
                  </pre>
                </section>
              ))
            )
          }
        </QueryState>
      )}
    </details>
  );
}
