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
import { DataTable } from "../ui/data-table.tsx";
import { ListFilters, matchesText, useListFilters } from "../ui/list-filters.tsx";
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
  const { conflictQ: q } = useListFilters(["conflictQ"]);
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
        {({ items }) => {
          if (items.length === 0) return <EmptyState>No merge conflicts.</EmptyState>;
          const shown = items.filter((c) => matchesText(q, ...c.cveIds, ...c.sharedAliases));
          return (
            <>
              <ListFilters
                label="Filter the merge conflicts"
                filters={[{ key: "conflictQ", label: "CVE or alias", type: "text" }]}
              />
              {shown.length === 0 ? (
                <EmptyState>No merge conflicts pass this filter.</EmptyState>
              ) : (
                <PagedRows items={shown} field="conflictsPage" label="Merge conflicts">
                  {(rows) => (
                    <DataTable
                      caption="Merge conflicts"
                      rows={rows}
                      rowKey={(c) => c.key}
                      columns={[
                        {
                          label: "CVE IDs",
                          cell: (c) => (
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
                          ),
                        },
                        {
                          label: "Records",
                          className: "text-dense text-text-secondary",
                          cell: (c) => (
                            <>
                              {c.recordCount} records, {c.heldBackCount} held back.
                              {c.sharedAliases.length > 0 && (
                                <> They share {c.sharedAliases.join(", ")}.</>
                              )}
                            </>
                          ),
                        },
                        {
                          label: "First seen",
                          className: "hidden whitespace-nowrap text-dense md:table-cell",
                          cell: (c) => <RelativeTime iso={c.firstDetectedAt.toISOString()} />,
                        },
                        {
                          label: "Actions",
                          hideLabel: true,
                          cell: (c) => (
                            <div className="flex flex-wrap justify-end gap-2">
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
                            </div>
                          ),
                        },
                      ]}
                    />
                  )}
                </PagedRows>
              )}
            </>
          );
        }}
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
  const {
    skipSource: source,
    skipKind: kind,
    skipQ: q,
  } = useListFilters(["skipSource", "skipKind", "skipQ"]);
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
        {({ items }) => {
          if (items.length === 0) return <EmptyState>Nothing skipped.</EmptyState>;
          const sourceIds = [...new Set(items.map((s) => s.sourceId))].sort();
          const shown = items.filter(
            (s) =>
              (source === "" || s.sourceId === source) &&
              (kind === "" || s.kind === kind) &&
              matchesText(q, s.key, s.reason),
          );
          return (
            <>
              <ListFilters
                label="Filter the skipped records"
                filters={[
                  {
                    key: "skipSource",
                    label: "Source",
                    type: "select",
                    options: sourceIds.map((id) => ({ value: id, label: id })),
                  },
                  {
                    key: "skipKind",
                    label: "Kind",
                    type: "select",
                    options: [
                      { value: "gap", label: "Day not read" },
                      { value: "skipped-record", label: "Record not stored" },
                    ],
                  },
                  { key: "skipQ", label: "Key or reason", type: "text" },
                ]}
              />
              {shown.length === 0 ? (
                <EmptyState>Nothing skipped passes these filters.</EmptyState>
              ) : (
                <PagedRows items={shown} field="skipsPage" label="Skipped records">
                  {(rows) => (
                    <DataTable
                      caption="Skipped by Syncs"
                      rows={rows}
                      rowKey={(s) => `${s.sourceId} ${s.kind} ${s.key}`}
                      columns={[
                        { label: "Source", className: "font-medium", cell: (s) => s.sourceId },
                        {
                          label: "Key",
                          cell: (s) => <span className="break-all font-mono">{s.key}</span>,
                        },
                        {
                          label: "Why",
                          className: "text-dense text-text-secondary",
                          cell: (s) => (
                            <>
                              {s.kind === "gap" ? "Day not read" : "Record not stored"}: {s.reason}
                            </>
                          ),
                        },
                        {
                          label: "Last seen",
                          className: "hidden whitespace-nowrap text-dense md:table-cell",
                          cell: (s) => <RelativeTime iso={s.lastSeenAt.toISOString()} />,
                        },
                        {
                          label: "Actions",
                          hideLabel: true,
                          cell: (s) => (
                            <div className="flex flex-wrap justify-end gap-2">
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
                            </div>
                          ),
                        },
                      ]}
                    />
                  )}
                </PagedRows>
              )}
            </>
          );
        }}
      </QueryState>
    </PageSection>
  );
}
