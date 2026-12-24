import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import { readMergeConflicts, readSourceSkips } from "../api/admin-review-requests.ts";
import { Card } from "../ui/card.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";

/**
 * The review queue's read-only lists (ADR-0051): merge conflicts (ADR-0026)
 * and what Syncs skipped (ADR-0024). Neither has an action: a conflict goes
 * once its Sources stop disagreeing, and a skip waits for a reload.
 */
export function MergeConflictList() {
  const conflicts = useQuery({
    queryKey: ADMIN_KEYS.mergeConflicts,
    queryFn: readMergeConflicts,
  });
  return (
    <PageSection id="conflicts" title="Merge conflicts">
      <p className="text-text-secondary">
        Data sources that would join two CVE IDs into one Advisory, so both are held back. Nothing
        to press: each goes away once the sources stop disagreeing. Open the CVEs to see why.
      </p>
      <QueryState query={conflicts} what="the merge conflicts">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No merge conflicts.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((c) => (
                <li key={c.cveIds.join(" ")} className="space-y-0.5 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap gap-x-3 font-medium font-mono">
                    {c.cveIds.map((id) => (
                      <Link key={id} to="/advisories/$id" params={{ id }} className="text-accent">
                        {id}
                      </Link>
                    ))}
                  </div>
                  <p className="text-dense text-text-secondary">
                    {c.recordCount} records, {c.heldBackCount} held back.{" "}
                    {c.sharedAliases.length > 0 && <>They share {c.sharedAliases.join(", ")}. </>}
                    First seen <RelativeTime iso={c.firstDetectedAt.toISOString()} />.
                  </p>
                </li>
              ))}
            </Card>
          )
        }
      </QueryState>
    </PageSection>
  );
}

export function SourceSkipList() {
  const skips = useQuery({
    queryKey: ADMIN_KEYS.sourceSkips,
    queryFn: readSourceSkips,
  });
  return (
    <PageSection id="skips" title="Skipped by Syncs">
      <p className="text-text-secondary">
        Days not read and records not stored, kept for a later reload.
      </p>
      <QueryState query={skips} what="the skipped records">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>Nothing skipped.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((s) => (
                <li
                  key={`${s.sourceId} ${s.kind} ${s.key}`}
                  className="flex flex-wrap gap-x-3 py-3 first:pt-0 last:pb-0"
                >
                  <span className="font-medium">{s.sourceId}</span>
                  <span className="font-mono">{s.key}</span>
                  <span className="text-text-secondary">
                    {s.kind === "gap" ? "day not read" : "record not stored"}: {s.reason}, last seen{" "}
                    <RelativeTime iso={s.lastSeenAt.toISOString()} />
                  </span>
                </li>
              ))}
            </Card>
          )
        }
      </QueryState>
    </PageSection>
  );
}
