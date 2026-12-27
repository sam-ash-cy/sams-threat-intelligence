import type { ProductPageResponse } from "@sti/core";
import { utcDay } from "@sti/core";
import { Badge } from "./badge.tsx";
import { countOf } from "./count-text.ts";
import { DataTable } from "./data-table.tsx";
import { Disclosure } from "./disclosure.tsx";
import { ExternalLink } from "./external-link.tsx";

/** A date, `yes` (ended) or `no` (not ended); null when the Source does not track it. */
type End = string | null;

const hasEnded = (end: End, today: string) =>
  end === "yes" || (end !== null && end !== "no" && end <= today);

function describeEnd(end: End, today: string): string {
  if (end === null) return "Not stated";
  if (end === "yes") return "Ended";
  if (end === "no") return "No date yet";
  return hasEnded(end, today) ? `Ended ${end}` : end;
}

/**
 * The latest version and which release cycles are still supported, then
 * every cycle's dates on request, from the lifecycle Source. Nothing when no Source gives cycles.
 * A version here is never called a fix: only Advisory data says what fixes what.
 */
export function LifecycleSummary({ product }: { product: ProductPageResponse }) {
  const { lifecycle, name } = product;
  if (lifecycle.length === 0) return null;
  const today = utcDay(new Date());
  const latest = lifecycle.find((c) => c.latestVersion !== null);
  // Supported only when the Source says so: a null end of life is "not stated", not support.
  const supported = lifecycle.filter((c) => c.eol !== null && !hasEnded(c.eol, today));
  const ended = lifecycle.filter((c) => hasEnded(c.eol, today)).length;
  const unstated = lifecycle.length - supported.length - ended;
  return (
    <div className="space-y-2">
      {latest && (
        <p>
          Latest version <span className="font-mono">{latest.latestVersion}</span>
          {latest.latestOn !== null && (
            <span className="text-text-secondary">, released {latest.latestOn}</span>
          )}
        </p>
      )}
      <p>
        {supported.length === 0 ? (
          ended === lifecycle.length ? (
            `Every release cycle of ${name} has reached end of life.`
          ) : (
            `No release cycle of ${name} has a stated end of life still to come.`
          )
        ) : (
          <>
            Supported:{" "}
            {supported.map((c, i) => (
              <span key={c.cycle}>
                {i > 0 && ", "}
                <span className="font-mono">{c.cycle}</span>
                {c.lts && " (LTS)"}
              </span>
            ))}
            .
            {ended > 0 && (
              <span className="text-text-secondary">
                {" "}
                {countOf(ended, "cycle has", "cycles have")} reached end of life.
              </span>
            )}
            {unstated > 0 && (
              <span className="text-text-secondary"> End of life not stated for {unstated}.</span>
            )}
          </>
        )}
      </p>
      <Disclosure look="plain" summary={`All release cycles (${lifecycle.length})`}>
        <DataTable
          caption={`Release cycles of ${name} and their support dates`}
          wide="min-w-xl"
          boxed={false}
          columns={[
            {
              label: "Cycle",
              rowHeader: true,
              cell: (c) => (
                <>
                  <span className="font-mono">{c.cycle}</span> {c.lts && <Badge>LTS</Badge>}{" "}
                  {hasEnded(c.eol, today) && <Badge variant="muted">End of life</Badge>}
                </>
              ),
            },
            { label: "Released", cell: (c) => c.releasedOn ?? "Not stated" },
            {
              label: "Latest",
              className: "font-mono",
              cell: (c) => c.latestVersion ?? "Not stated",
            },
            { label: "Active support until", cell: (c) => describeEnd(c.supportUntil, today) },
            { label: "End of life", cell: (c) => describeEnd(c.eol, today) },
          ]}
          rows={lifecycle}
          rowKey={(c) => c.cycle}
        />
      </Disclosure>
      <LifecycleCredit product={product} />
    </div>
  );
}

/** The credit the lifecycle Source asks for, wherever its data is shown. */
function LifecycleCredit({ product: { lifecycleSource } }: { product: ProductPageResponse }) {
  if (lifecycleSource === null) return null;
  return (
    <p className="text-dense text-text-secondary">
      {lifecycleSource.notice}{" "}
      <ExternalLink href={lifecycleSource.homepage}>{lifecycleSource.name}</ExternalLink>
    </p>
  );
}

/** The newest releases a Source states, with their links and its credit. */
export function RecentReleases({ product }: { product: ProductPageResponse }) {
  if (product.releases.length === 0) return null;
  return (
    <div className="space-y-2">
      <ul aria-label="Recent releases" className="space-y-1">
        {product.releases.map((r) => (
          <li key={r.version}>
            {r.url === null ? (
              <span className="font-mono">{r.version}</span>
            ) : (
              <ExternalLink href={r.url}>{r.version}</ExternalLink>
            )}
            {r.releasedOn !== null && (
              <span className="text-text-secondary">
                {" "}
                released{" "}
                <time dateTime={r.releasedOn} className="tabular-nums">
                  {r.releasedOn}
                </time>
              </span>
            )}
          </li>
        ))}
      </ul>
      <LifecycleCredit product={product} />
    </div>
  );
}
