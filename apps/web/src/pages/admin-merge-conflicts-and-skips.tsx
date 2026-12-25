import type { AdminMergeConflictList, AdminSourceSkip } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  actOnMergeConflict,
  actOnSourceSkip,
  readMergeConflicts,
  readSourceSkips,
} from "../api/admin-review-requests.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { PagedRows } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";

type Action = "resolve" | "dismiss";
type Conflict = AdminMergeConflictList["items"][number];

const FAILED = "Could not do that. It may already be gone; the list is reloaded.";

/**
 * CVE IDs the rebuild would not merge. Resolve sends the records back to the next rebuild,
 * which stores the conflict again if the sources still disagree; Dismiss hides it until the
 * sources change what they say.
 */
export function MergeConflictList({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const conflicts = useQuery({ queryKey: ADMIN_KEYS.mergeConflicts, queryFn: readMergeConflicts });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const act = useMutation({
    mutationFn: ({ c, action }: { c: Conflict; action: Action }) =>
      actOnMergeConflict(csrfToken, action, c.key),
    onSuccess: (_, { c, action }) =>
      setNotice({
        done: true,
        text:
          action === "resolve"
            ? `Sent ${c.cveIds.join(", ")} back to the next rebuild.`
            : `Dismissed the conflict for ${c.cveIds.join(", ")}.`,
      }),
    onError: () => setNotice({ done: false, text: FAILED }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ADMIN_KEYS.mergeConflicts });
      void client.invalidateQueries({ queryKey: ADMIN_KEYS.audit });
    },
  });
  const ask = (c: Conflict, action: Action) =>
    window.confirm(
      action === "resolve"
        ? `Send ${c.cveIds.join(", ")} back to the next rebuild? It shows again if the sources still disagree.`
        : `Dismiss the conflict for ${c.cveIds.join(", ")}? It shows again only if it changes.`,
    ) && act.mutate({ c, action });
  return (
    <PageSection id="conflicts" title="Merge conflicts">
      <p className="text-text-secondary">
        Data sources that would join two CVE IDs into one Advisory, so both are held back. Open the
        CVEs to see why. Resolve once the sources are fixed; Dismiss to hide one that is expected.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={conflicts} what="the merge conflicts">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No merge conflicts.</EmptyState>
          ) : (
            <PagedRows items={items} field="conflictsPage" label="Merge conflicts">
              {(rows) => (
                <Card as="ul" className="divide-y divide-hairline border-l-4 border-l-warning">
                  {rows.map((c) => (
                    <li
                      key={c.key}
                      className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap gap-x-3 font-medium font-mono">
                          {c.cveIds.map((id) => (
                            <Link
                              key={id}
                              to="/advisories/$id"
                              params={{ id }}
                              className="text-accent"
                            >
                              {id}
                            </Link>
                          ))}
                        </div>
                        <p className="text-dense text-text-secondary">
                          {c.recordCount} records, {c.heldBackCount} held back.{" "}
                          {c.sharedAliases.length > 0 && (
                            <>They share {c.sharedAliases.join(", ")}. </>
                          )}
                          First seen <RelativeTime iso={c.firstDetectedAt.toISOString()} />.
                        </p>
                      </div>
                      <Button
                        disabled={act.isPending}
                        aria-label={`Resolve the conflict for ${c.cveIds.join(", ")}`}
                        onClick={() => ask(c, "resolve")}
                      >
                        Resolve
                      </Button>
                      <Button
                        variant="quiet"
                        disabled={act.isPending}
                        aria-label={`Dismiss the conflict for ${c.cveIds.join(", ")}`}
                        onClick={() => ask(c, "dismiss")}
                      >
                        Dismiss
                      </Button>
                    </li>
                  ))}
                </Card>
              )}
            </PagedRows>
          )
        }
      </QueryState>
    </PageSection>
  );
}

/**
 * Days not read and records not stored. Resolve forgets one, for when it was reloaded by hand;
 * Dismiss hides it until a Sync skips it again for another reason.
 */
export function SourceSkipList({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const skips = useQuery({ queryKey: ADMIN_KEYS.sourceSkips, queryFn: readSourceSkips });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const act = useMutation({
    mutationFn: ({ s, action }: { s: AdminSourceSkip; action: Action }) =>
      actOnSourceSkip(csrfToken, action, s),
    onSuccess: (_, { s, action }) =>
      setNotice({
        done: true,
        text: `${action === "resolve" ? "Resolved" : "Dismissed"} ${s.sourceId} ${s.key}.`,
      }),
    onError: () => setNotice({ done: false, text: FAILED }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ADMIN_KEYS.sourceSkips });
      void client.invalidateQueries({ queryKey: ADMIN_KEYS.audit });
    },
  });
  const ask = (s: AdminSourceSkip, action: Action) =>
    window.confirm(
      action === "resolve"
        ? `Mark ${s.sourceId} ${s.key} as resolved? Only do this once it was reloaded.`
        : `Dismiss ${s.sourceId} ${s.key}? It shows again only if it is skipped for another reason.`,
    ) && act.mutate({ s, action });
  return (
    <PageSection id="skips" title="Skipped by Syncs">
      <p className="text-text-secondary">
        Days not read and records not stored, kept for a later reload.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={skips} what="the skipped records">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>Nothing skipped.</EmptyState>
          ) : (
            <PagedRows items={items} field="skipsPage" label="Skipped records">
              {(rows) => (
                <Card as="ul" className="divide-y divide-hairline">
                  {rows.map((s) => (
                    <li
                      key={`${s.sourceId} ${s.kind} ${s.key}`}
                      className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 flex-1 flex-wrap gap-x-3">
                        <span className="font-medium">{s.sourceId}</span>
                        <span className="break-all font-mono">{s.key}</span>
                        <span className="text-text-secondary">
                          {s.kind === "gap" ? "day not read" : "record not stored"}: {s.reason},
                          last seen <RelativeTime iso={s.lastSeenAt.toISOString()} />
                        </span>
                      </div>
                      <Button
                        disabled={act.isPending}
                        aria-label={`Resolve ${s.sourceId} ${s.key}`}
                        onClick={() => ask(s, "resolve")}
                      >
                        Resolve
                      </Button>
                      <Button
                        variant="quiet"
                        disabled={act.isPending}
                        aria-label={`Dismiss ${s.sourceId} ${s.key}`}
                        onClick={() => ask(s, "dismiss")}
                      >
                        Dismiss
                      </Button>
                    </li>
                  ))}
                </Card>
              )}
            </PagedRows>
          )
        }
      </QueryState>
    </PageSection>
  );
}
