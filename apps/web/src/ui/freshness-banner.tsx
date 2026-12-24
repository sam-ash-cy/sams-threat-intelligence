import { Link } from "@tanstack/react-router";
import { useSources } from "../api/api-queries.ts";

/**
 * The quiet banner on every page when the server says data is partial or stale
 * (ADR-0016, ADR-0057). Nothing while loading, after a failure, or when unknown.
 */
export function FreshnessBanner() {
  const { data } = useSources();
  if (data === undefined || (data.freshness !== "partial" && data.freshness !== "stale")) {
    return null;
  }
  const behind =
    data.sourcesBehind === 1
      ? "1 data source is late"
      : `${data.sourcesBehind} data sources are late`;
  return (
    <p
      role="status"
      className="border-hairline border-b bg-surface px-4 py-2 text-center text-dense"
    >
      {data.freshness === "stale" ? `Data may be out of date: ${behind}.` : `${behind}.`}{" "}
      <Link to="/about" hash="sources" className="text-accent">
        See data sources
      </Link>
    </p>
  );
}
