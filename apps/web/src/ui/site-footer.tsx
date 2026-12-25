import { NVD_NOTICE, type SourceListResponse } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { useSources } from "../api/api-queries.ts";
import { SiteLogo } from "./icons.tsx";
import { RelativeTime } from "./relative-time.tsx";

/**
 * What the site is, the links, the NVD notice its terms ask for and
 * the one freshness line, judged by the server.
 */
export function SiteFooter() {
  const sources = useSources();
  return (
    <footer className="mt-12 border-hairline border-t bg-surface px-4 text-dense text-text-secondary lg:px-10">
      <div className="mx-auto flex max-w-page flex-col gap-4 py-6 lg:flex-row lg:justify-between">
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-bold text-body text-text">
            <SiteLogo />
            Threat Intel
          </p>
          <p>
            Published security advisories for a hand-picked list of tracked products, merged from
            public data sources.
          </p>
          {/* Say nothing while loading or after a failed request, not a false "Not synced yet". */}
          {sources.data && (
            <p>
              <FreshnessLine sources={sources.data} />
            </p>
          )}
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
            {FOOTER_LINKS.map(([to, label]) => (
              <Link
                key={to}
                to={to}
                className="inline-flex min-h-target items-center font-medium hover:text-text"
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <p className="max-w-md lg:text-right">{NVD_NOTICE}</p>
      </div>
    </footer>
  );
}

const FOOTER_LINKS = [
  ["/about", "About"],
  ["/status", "Data sources and status"],
  ["/suggest", "Suggest a product"],
  ["/ecosystems", "Package ecosystems"],
  ["/threat-profiles", "Threat profiles"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms of use"],
] as const;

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
