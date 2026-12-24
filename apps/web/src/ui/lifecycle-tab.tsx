import type { ProductPageResponse } from "@sti/core";
import { Chip } from "./chip.tsx";
import { ExternalLink } from "./external-link.tsx";
import { PageSection } from "./page-section.tsx";
import { EmptyState } from "./page-states.tsx";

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

const head = "py-1 pr-3 font-normal";

/**
 * Release cycles with their support dates, and the latest releases (ADR-0045).
 * A release here is not called a fix: only Advisory data says what fixes what.
 */
export function LifecycleTab({ product }: { product: ProductPageResponse }) {
  const { lifecycle, releases, lifecycleSource, identifiers, name } = product;
  if (lifecycle.length === 0) {
    return (
      <EmptyState>
        {identifiers.some((i) => i.kind === "endoflife-date")
          ? `No lifecycle data for ${name} yet.`
          : `${name} has no endoflife.date Identifier in the Catalog.`}
      </EmptyState>
    );
  }
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-4">
      {/* Wide table pattern (ADR-0058): scrolls sideways, first column stays. */}
      <section
        aria-label="Lifecycle table"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
        tabIndex={0}
        className="overflow-x-auto"
      >
        <table className="w-full min-w-xl border-collapse text-left text-dense">
          <caption className="sr-only">Release cycles of {name} and their support dates</caption>
          <thead className="text-text-secondary">
            <tr>
              <th scope="col" className={`sticky left-0 bg-page ${head}`}>
                Cycle
              </th>
              {["Released", "Latest", "Active support until", "End of life"].map((h) => (
                <th key={h} scope="col" className={head}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lifecycle.map((c) => (
              <tr key={c.cycle} className="border-hairline border-t align-top">
                <th scope="row" className="sticky left-0 bg-page py-2 pr-3 font-normal">
                  <span className="font-mono">{c.cycle}</span> {c.lts && <Chip>LTS</Chip>}{" "}
                  {hasEnded(c.eol, today) && <Chip>End of life</Chip>}
                </th>
                <td className="py-2 pr-3">{c.releasedOn ?? "Not stated"}</td>
                <td className="py-2 pr-3 font-mono">{c.latestVersion ?? "Not stated"}</td>
                <td className="py-2 pr-3">{describeEnd(c.supportUntil, today)}</td>
                <td className="py-2 pr-3">{describeEnd(c.eol, today)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {releases.length > 0 && (
        <PageSection title="Recent releases">
          <ul>
            {releases.map((r) => (
              <li key={r.version}>
                {r.url === null ? (
                  <span className="font-mono">{r.version}</span>
                ) : (
                  <ExternalLink href={r.url}>{r.version}</ExternalLink>
                )}
                {r.releasedOn !== null && (
                  <span className="text-text-secondary"> · {r.releasedOn}</span>
                )}
              </li>
            ))}
          </ul>
        </PageSection>
      )}
      {lifecycleSource && (
        <p className="text-text-secondary text-xs">
          {lifecycleSource.notice}{" "}
          <ExternalLink href={lifecycleSource.homepage}>{lifecycleSource.name}</ExternalLink>
        </p>
      )}
    </div>
  );
}
