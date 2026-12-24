import { NVD_NOTICE, type SourceListResponse } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { useSources } from "../api/api-queries.ts";
import { RelativeTime } from "./relative-time.tsx";

/**
 * What the site is, the links, the NVD notice its terms ask for (ADR-0014) and
 * the one freshness line, judged by the server (ADR-0057).
 */
export function SiteFooter() {
  const sources = useSources();
  return (
    <footer className="mx-auto mt-12 max-w-page space-y-1 border-hairline border-t px-4 py-6 text-dense text-text-secondary">
      <p>
        Published security advisories for a hand-picked list of tracked products, merged from public
        data sources.
      </p>
      {/* Say nothing while loading or after a failed request, not a false "Not synced yet". */}
      {sources.data && (
        <p>
          <FreshnessLine sources={sources.data} />
        </p>
      )}
      <p className="flex flex-wrap gap-x-3">
        <Link to="/about" className="inline-flex min-h-target items-center text-accent">
          About
        </Link>
        <Link to="/status" className="inline-flex min-h-target items-center text-accent">
          Data sources and status
        </Link>
        <Link to="/ecosystems" className="inline-flex min-h-target items-center text-accent">
          Package ecosystems
        </Link>
        <Link to="/threat-profiles" className="inline-flex min-h-target items-center text-accent">
          Threat profiles
        </Link>
        <Link to="/suggest" className="inline-flex min-h-target items-center text-accent">
          Suggest a product
        </Link>
      </p>
      <p>{NVD_NOTICE}</p>
    </footer>
  );
}

/** The newest success is never shown as proof that every Source is current. */
function FreshnessLine({
  sources: { items, freshness, sourcesBehind },
}: {
  sources: SourceListResponse;
}) {
  const newest = items
    .flatMap((s) => (s.lastSuccessAt === null ? [] : [s.lastSuccessAt]))
    .sort((a, b) => b.getTime() - a.getTime())[0];
  if (newest === undefined) return <>Not synced yet.</>;
  return (
    <>
      Last synced <RelativeTime iso={newest.toISOString()} />.{" "}
      {freshness === "current" && "Every data source is up to date."}
      {freshness === "stale" && "Data may be out of date."}
      {freshness === "partial" &&
        `${sourcesBehind} ${sourcesBehind === 1 ? "data source is" : "data sources are"} late.`}
      {freshness === "unknown" && "Freshness unknown."}
    </>
  );
}
