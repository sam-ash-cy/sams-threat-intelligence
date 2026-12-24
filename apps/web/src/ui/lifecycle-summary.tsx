import type { ProductPageResponse } from "@sti/core";
import { Card } from "./card.tsx";
import { Chip } from "./chip.tsx";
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

const head = "py-1 pr-3 font-normal";

/**
 * The latest version and which release cycles are still supported, then
 * every cycle's dates on request, from the lifecycle Source (ADR-0045,
 * ADR-0059 section 2). Shown only when a Source gives cycles. A version here
 * is never called a fix: only Advisory data says what fixes what.
 */
export function LifecycleSummary({ product }: { product: ProductPageResponse }) {
  const { lifecycle, lifecycleSource, name } = product;
  if (lifecycle.length === 0) return null;
  const today = new Date().toISOString().slice(0, 10);
  const latest = lifecycle.find((c) => c.latestVersion !== null);
  const supported = lifecycle.filter((c) => !hasEnded(c.eol, today));
  const ended = lifecycle.length - supported.length;
  return (
    <Card as="section" aria-label="Versions and support" className="space-y-2">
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
          `Every release cycle of ${name} has reached end of life.`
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
            {ended > 0 && (
              <span className="text-text-secondary">
                {" "}
                · {ended} {ended === 1 ? "cycle has" : "cycles have"} reached end of life
              </span>
            )}
          </>
        )}
      </p>
      <details className="text-dense">
        <summary className="min-h-target cursor-pointer">
          All release cycles ({lifecycle.length})
        </summary>
        {/* Wide table pattern (ADR-0058): scrolls sideways, first column stays. */}
        <section
          aria-label="Lifecycle table"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
          tabIndex={0}
          className="mt-2 overflow-x-auto"
        >
          <table className="w-full min-w-xl border-collapse text-left">
            <caption className="sr-only">Release cycles of {name} and their support dates</caption>
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className={`sticky left-0 bg-surface ${head}`}>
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
                  <th scope="row" className="sticky left-0 bg-surface py-2 pr-3 font-normal">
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
      </details>
      {lifecycleSource && (
        <p className="text-text-secondary text-xs">
          {lifecycleSource.notice}{" "}
          <ExternalLink href={lifecycleSource.homepage}>{lifecycleSource.name}</ExternalLink>
        </p>
      )}
    </Card>
  );
}

/** The newest releases a Source states, with their links (ADR-0045). */
export function RecentReleases({ product }: { product: ProductPageResponse }) {
  if (product.releases.length === 0) return null;
  return (
    <ul aria-label="Recent releases" className="space-y-1">
      {product.releases.map((r) => (
        <li key={r.version}>
          {r.url === null ? (
            <span className="font-mono">{r.version}</span>
          ) : (
            <ExternalLink href={r.url}>{r.version}</ExternalLink>
          )}
          {r.releasedOn !== null && <span className="text-text-secondary"> · {r.releasedOn}</span>}
        </li>
      ))}
    </ul>
  );
}
