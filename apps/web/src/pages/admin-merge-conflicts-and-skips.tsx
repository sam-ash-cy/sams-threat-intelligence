import { useQuery } from "@tanstack/react-query";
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
    queryKey: ["admin", "review", "merge-conflicts"],
    queryFn: readMergeConflicts,
  });
  return (
    <PageSection title="Review queue: merge conflicts">
      <p className="text-text-secondary">
        Sources that would join two CVE IDs into one Advisory. Each goes away once the Sources stop
        disagreeing.
      </p>
      <QueryState query={conflicts} what="the merge conflicts">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No merge conflicts.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((c) => (
                <li key={c.cveIds.join(" ")} className="space-y-0.5 py-3 first:pt-0 last:pb-0">
                  <div className="font-medium font-mono">{c.cveIds.join(" · ")}</div>
                  <div className="flex flex-wrap gap-x-3 text-text-secondary">
                    <span>
                      {c.recordCount} records, {c.heldBackCount} held back
                    </span>
                    {c.sharedAliases.length > 0 && (
                      <span>shared Aliases {c.sharedAliases.join(", ")}</span>
                    )}
                    <span>
                      since <RelativeTime iso={c.firstDetectedAt.toISOString()} />
                    </span>
                  </div>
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
    queryKey: ["admin", "review", "source-skips"],
    queryFn: readSourceSkips,
  });
  return (
    <PageSection title="Review queue: skipped by Syncs">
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
