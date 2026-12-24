import type { AdvisoryPageResponse, ReferenceType } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useAdvisory, useAdvisorySourceRecords } from "../api/api-queries.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Card } from "../ui/card.tsx";
import { ExploitedBadge } from "../ui/exploited-badge.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonPage, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SectionHeading } from "../ui/section-heading.tsx";
import { SeverityBadge } from "../ui/severity-badge.tsx";
import { VendorFixPanel } from "../ui/vendor-fix-panel.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/advisories/$id");
const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? "unknown";

/** `/advisories/:id`: one Advisory; any Alias moves the URL to its display ID (ADR-0016). */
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

/** The order references are grouped in on the page (ADR-0016, ADR-0033). */
const REFERENCE_GROUPS: readonly { type: ReferenceType; label: string }[] = [
  { type: "advisory", label: "Advisory" },
  { type: "patch", label: "Patch" },
  { type: "exploit", label: "Exploit" },
  { type: "other", label: "Other" },
];

/**
 * The page in ADR-0059's order: summary, description, affected Products,
 * vendor fixes, enrichment, references, Sources, timeline, raw records.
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

  return (
    <article className="space-y-4">
      <Breadcrumbs
        items={[
          { label: "Categories", link: { to: "/categories" } },
          first && {
            label: first.name,
            link: { to: "/products/$slug", params: { slug: first.slug } },
          },
          { label: a.id, mono: true },
        ]}
      />
      <PageHeader
        title={a.title}
        eyebrow={
          <p className="flex flex-wrap items-center gap-3">
            <SeverityBadge severity={a.severity} score={a.cvssScore} cvssVersion={a.cvssVersion} />
            {a.exploitedAt && <ExploitedBadge addedOn={a.exploitedAt.toISOString()} />}
            {a.zeroDay && (
              // Set by the Admin only, with the statement as proof (ADR-0047).
              <span>
                <ExternalLink href={a.zeroDay.proofUrl}>
                  Exploited before a fix ({a.zeroDay.statedBy}, {a.zeroDay.statedOn})
                </ExternalLink>
              </span>
            )}
          </p>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-text-secondary">
          <ul aria-label="Aliases" className="flex flex-wrap items-center gap-2 font-mono">
            {a.aliases.map((alias) => (
              <li key={alias.id}>{alias.id}</li>
            ))}
            <li>
              <CopyButton text={a.aliases.map((alias) => alias.id).join(" ")} />
            </li>
          </ul>
          <p>
            Published {day(a.publishedAt)} · Updated {day(a.modifiedAt)}
          </p>
        </div>
      </PageHeader>

      <Card as="section">
        <SectionHeading>Description</SectionHeading>
        {/* Plain text from Sources; React escapes it (ADR-0022). */}
        <p className="whitespace-pre-line">{a.description || "No description published."}</p>
      </Card>
      <AffectedProducts advisory={a} />
      <VendorFixPanel remediations={a.remediations} sourceName={sourceName} />
      <div className="grid gap-4 lg:grid-cols-2">
        <EnrichmentCard advisory={a} />
        <ExploitPrediction epss={a.epss} />
      </div>
      <Card as="section">
        <SectionHeading>Bulletins</SectionHeading>
        {/* Bulletins naming one of its Aliases, from every feed: its stories gathered (ADR-0042). */}
        <BulletinList
          params={new URLSearchParams({ advisory: a.id, limit: "5" })}
          empty="No Bulletin names this Advisory yet."
        />
      </Card>
      <Card as="section">
        <SectionHeading>References</SectionHeading>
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
                  <li key={r.url}>
                    <ExternalLink href={r.url} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section">
          <SectionHeading>Sources</SectionHeading>
          <ul className="space-y-2">
            {a.sources.map((s) => (
              <li key={`${s.sourceId} ${s.externalId}`}>
                {s.recordUrl ? (
                  <ExternalLink href={s.recordUrl}>
                    {s.attribution?.name ?? s.sourceId}
                  </ExternalLink>
                ) : (
                  <span>{s.attribution?.name ?? s.sourceId}</span>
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
                  <p className="text-text-secondary text-xs">{s.attribution.notice}</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card as="section">
          <SectionHeading>Timeline</SectionHeading>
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
        </Card>
      </div>
      <RawSourceRecords id={a.id} count={a.sources.length} />
    </article>
  );
}

/** The matched Catalog Products, then the affected versions exactly as each Source published them. */
function AffectedProducts({ advisory: a }: { advisory: AdvisoryPageResponse }) {
  return (
    <Card as="section">
      <SectionHeading>Affected Products and versions</SectionHeading>
      {a.products.length === 0 && (
        <p className="text-text-secondary">No Product in the Catalog is matched.</p>
      )}
      <ul className="mb-3 space-y-1">
        {a.products.map((p) => (
          <li key={p.slug}>
            <Link to="/products/$slug" params={{ slug: p.slug }} className="text-accent">
              {p.name}
            </Link>{" "}
            <span className="text-text-secondary">
              ({p.tier}
              {p.identifier ? `: ${p.identifier.label}` : ""})
            </span>
          </li>
        ))}
      </ul>
      <SectionHeading level={3}>Versions (as published)</SectionHeading>
      {a.affected.length === 0 && (
        <p className="text-text-secondary">No version ranges published.</p>
      )}
      <ul className="space-y-2">
        {a.affected.map((item) => (
          <li key={`${item.sourceId} ${item.label}`}>
            <span className="font-mono">{item.label}</span>{" "}
            <span className="text-text-secondary">from {item.sourceId}</span>
            <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs">
              {JSON.stringify(item.versions, null, 1)}
            </pre>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** One decimal, never rounded to a certainty (0.0% or 100.0%) that the number is not. */
function percent(share: number) {
  if (share > 0 && share < 0.001) return "<0.1%";
  if (share < 1 && share > 0.999) return ">99.9%";
  return `${(share * 100).toFixed(1)}%`;
}

/** A probability estimate, kept apart from severity and Exploited (ADR-0044). */
function ExploitPrediction({ epss }: { epss: AdvisoryPageResponse["epss"] }) {
  return (
    <Card as="section">
      <SectionHeading>Exploit prediction (EPSS)</SectionHeading>
      {epss === null ? (
        <p className="text-text-secondary">No data.</p>
      ) : (
        <>
          <p>
            <span className="font-semibold tabular-nums">{percent(epss.score)}</span> estimated
            chance of exploitation in the next 30 days.
          </p>
          <p>Percentile: {percent(epss.percentile)} of scored CVEs are at or below this.</p>
          <p className="text-text-secondary text-xs">
            A model's estimate, not a fact from a Source. Scored {epss.scoreDate}, model{" "}
            {epss.modelVersion}. Source:{" "}
            <ExternalLink href="https://www.first.org/epss/">FIRST EPSS</ExternalLink>
          </p>
        </>
      )}
    </Card>
  );
}

const yesNo = (value: boolean | null) => (value === null ? "no data" : value ? "yes" : "no");

/**
 * Weaknesses, vector, CISA's SSVC and KEV's ransomware flag, each under its
 * own label; a missing value says "no data", never zero (ADR-0044).
 */
function EnrichmentCard({ advisory: a }: { advisory: AdvisoryPageResponse }) {
  return (
    <Card as="section">
      <SectionHeading>Weaknesses and exploitation</SectionHeading>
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
                    <span className="text-text-secondary text-xs">
                      from{" "}
                      {[...w.sources, ...(w.fromCisaAdp ? ["CISA Vulnrichment"] : [])].join(", ")}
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
          <dd className="break-all font-mono text-xs">{a.cvssVector ?? "No data"}</dd>
        </div>
        <div>
          <dt className="text-text-secondary">CISA SSVC</dt>
          <dd>
            {a.ssvc === null ? (
              "No data"
            ) : (
              <>
                Exploitation {a.ssvc.exploitation ?? "no data"} · Automatable{" "}
                {yesNo(a.ssvc.automatable)} · Technical impact {a.ssvc.technicalImpact ?? "no data"}
                {a.ssvc.assessedAt && ` (${day(a.ssvc.assessedAt)})`}
              </>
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
    </Card>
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
    <details className="text-xs">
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

/** Collapsed until opened, then loads the raw records and shows them as escaped text (ADR-0022). */
function RawSourceRecords({ id, count }: { id: string; count: number }) {
  const [open, setOpen] = useState(false);
  const records = useAdvisorySourceRecords(id, open);
  return (
    <Card
      as="details"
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
                  <h3 className="font-mono text-xs">
                    {r.sourceId} · {r.externalId}
                  </h3>
                  <pre className="mt-1 max-h-96 overflow-auto rounded-control bg-page p-2 font-mono text-xs">
                    {JSON.stringify(r.payload, null, 2)}
                  </pre>
                </section>
              ))
            )
          }
        </QueryState>
      )}
    </Card>
  );
}
