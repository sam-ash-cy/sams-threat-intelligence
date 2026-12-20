import { Link } from "@tanstack/react-router";
import { useSources } from "../api/api-queries.ts";
import { RelativeTime } from "./relative-time.tsx";

/** When data was last synced, and the NVD notice its terms ask for (ADR-0014, ADR-0016). */
export function SiteFooter() {
  const sources = useSources();
  const lastSync = (sources.data?.items ?? [])
    .map((s) => s.lastSuccessAt)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  // shortcut: no stale-data banner; add it once /api/sources returns each Source's Sync interval.
  return (
    <footer className="mx-auto mt-12 max-w-screen-2xl space-y-1 border-hairline border-t px-4 py-6 text-text-secondary text-xs">
      <p>
        {/* Say nothing while loading or after a failed request, not a false "Not synced yet". */}
        {sources.data &&
          (lastSync ? (
            <>
              Last synced <RelativeTime iso={lastSync.toISOString()} />.
            </>
          ) : (
            "Not synced yet."
          ))}{" "}
        <Link to="/about" className="text-accent">
          Sources and terms
        </Link>
      </p>
      <p>This product uses the NVD API but is not endorsed or certified by the NVD.</p>
    </footer>
  );
}
