import type { AdvisoryPageResponse, ReferenceType } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useAdvisory, useAdvisorySourceRecords } from "../api/api-queries.ts";
import { isNotFound } from "../api/read-api.ts";
import { ExploitedBadge } from "../ui/exploited-badge.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { ErrorState, SkeletonRows } from "../ui/page-states.tsx";
import { SeverityBadge } from "../ui/severity-badge.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/advisories/$id");
const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? "unknown";

/** `/advisories/:id`: one Advisory; any Alias moves the URL to its display ID (ADR-0016). */
export function AdvisoryPage() {
  const { id } = route.useParams();
  const navigate = route.useNavigate();
  const advisory = useAdvisory(id);
  const displayId = advisory.data?.id;

  useEffect(() => {
    if (displayId && displayId !== id) {
      void navigate({ params: { id: displayId }, replace: true });
    }
  }, [displayId, id, navigate]);

  if (advisory.isPending) return <SkeletonRows count={6} />;
  if (isNotFound(advisory.error)) return <NotFoundPage what="Advisory" />;
  if (advisory.isError)
    return (
      <ErrorState what="this Advisory" error={advisory.error} onRetry={() => advisory.refetch()} />
    );
  return <AdvisoryDetails advisory={advisory.data} />;
}

const card = "rounded-[6px] border border-hairline bg-surface p-4";

/** The order references are grouped in on the page (ADR-0016, ADR-0032). */
const REFERENCE_GROUPS: readonly { type: ReferenceType; label: string }[] = [
  { type: "advisory", label: "Advisory" },
  { type: "patch", label: "Patch" },
  { type: "exploit", label: "Exploit" },
  { type: "other", label: "Other" },
];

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

  return (
    <article className="space-y-4">
      <nav aria-label="Breadcrumbs" className="text-text-secondary">
        <Link to="/categories">Categories</Link>
        {first && (
          <>
            {" / "}
            <Link to="/products/$slug" params={{ slug: first.slug }}>
              {first.name}
            </Link>
          </>
        )}
        {" / "}
        <span aria-current="page" className="font-mono">
          {a.id}
        </span>
      </nav>
      <header className="space-y-2">
        <p className="flex flex-wrap items-center gap-3">
          <SeverityBadge severity={a.severity} score={a.cvssScore} cvssVersion={a.cvssVersion} />
          {a.exploitedAt && <ExploitedBadge addedOn={a.exploitedAt.toISOString()} />}
        </p>
        <h1 className="font-semibold text-2xl">{a.title}</h1>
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
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          <section className={card}>
            <h2 className="mb-2 font-medium">Description</h2>
            {/* Plain text from Sources; React escapes it (ADR-0022). */}
            <p className="whitespace-pre-line">{a.description || "No description published."}</p>
          </section>
          <section className={card}>
            <h2 className="mb-2 font-medium">Affected versions (as published)</h2>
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
          </section>
          <section className={card}>
            <h2 className="mb-2 font-medium">References</h2>
            {REFERENCE_GROUPS.map(({ type, label }) => {
              const links = a.references.filter((r) => r.type === type);
              if (links.length === 0) return null;
              return (
                <div key={type} className="mb-3 last:mb-0">
                  <h3 className="mb-1 text-text-secondary text-xs">{label}</h3>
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
          </section>
          <RawSourceRecords id={a.id} count={a.sources.length} />
        </div>

        <aside className="space-y-4">
          <section className={card}>
            <h2 className="mb-2 font-medium">Affects</h2>
            <ul className="space-y-1">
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
          </section>
          <section className={card}>
            <h2 className="mb-2 font-medium">Sources</h2>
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
                      <ExternalLink href={s.attribution.termsUrl}>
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
          </section>
          <section className={card}>
            <h2 className="mb-2 font-medium">Timeline</h2>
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
          </section>
        </aside>
      </div>
    </article>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy IDs"
      onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true))}
      className="inline-flex min-h-6 items-center gap-1 rounded-[6px] px-1 hover:bg-hairline"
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
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className={card}>
      <summary className="cursor-pointer">Raw source records ({count})</summary>
      {records.isPending && open && <p className="mt-2 text-text-secondary">Loading…</p>}
      {records.isError && (
        <ErrorState
          what="the raw records"
          error={records.error}
          onRetry={() => records.refetch()}
        />
      )}
      {records.data?.items.map((r) => (
        <section key={`${r.sourceId} ${r.externalId}`} className="mt-3">
          <h3 className="font-mono text-xs">
            {r.sourceId} · {r.externalId}
          </h3>
          <pre className="mt-1 max-h-96 overflow-auto rounded-[6px] bg-page p-2 font-mono text-xs">
            {JSON.stringify(r.payload, null, 2)}
          </pre>
        </section>
      ))}
    </details>
  );
}
