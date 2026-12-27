import type { AdminMergeConflictList, AdminSourceSkip } from "@sti/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  actOnMergeConflict,
  actOnSourceSkip,
  readMergeConflicts,
  readSourceSkips,
} from "../api/admin-review-requests.ts";
import { useRefreshAdminLists } from "../api/use-refresh-admin-lists.ts";
import { hasEveryWord } from "../ui/filter-by-name.ts";
import { useListFilters } from "../ui/list-filters.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState } from "../ui/page-states.tsx";
import { AdvisoryLink } from "../ui/record-links.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";
import { AdminFilteredTable, RowActions } from "./admin-filtered-table.tsx";

type Action = "resolve" | "dismiss";
type Conflict = AdminMergeConflictList["items"][number];

const SKIP_KIND_WORDS = { gap: "Day not read", "skipped-record": "Record not stored" } as const;
const FAILED = "Could not do that. It may already be gone; the list is reloaded.";

/**
 * CVE IDs the rebuild would not merge. Resolve sends the records back to the next rebuild,
 * which stores the conflict again if the sources still disagree; Dismiss hides it until the
 * sources change what they say.
 */
export function MergeConflictList({ csrfToken }: { csrfToken: string }) {
  const refresh = useRefreshAdminLists(ADMIN_KEYS.mergeConflicts);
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
    onSettled: refresh,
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
        {({ items }) => (
          <AdminFilteredTable
            items={items}
            passes={(c) => hasEveryWord(q, ...c.cveIds, ...c.sharedAliases)}
            things="merge conflicts"
            none="No merge conflicts."
            filterLabel="Filter the merge conflicts"
            filters={[{ key: "conflictQ", label: "CVE or alias", type: "text" }]}
            pageField="conflictsPage"
            caption="Merge conflicts"
            rowKey={(c) => c.key}
            columns={[
              {
                label: "CVE IDs",
                cell: (c) => (
                  <div className="flex flex-wrap gap-x-3">
                    {c.cveIds.map((id) => (
                      <AdvisoryLink key={id} id={id} />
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
                    {c.sharedAliases.length > 0 && <> They share {c.sharedAliases.join(", ")}.</>}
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
                  <RowActions
                    about={`the conflict for ${c.cveIds.join(", ")}`}
                    disabled={act.isPending}
                    actions={[
                      { label: "Resolve", onClick: () => ask(c, "resolve") },
                      { label: "Dismiss", variant: "quiet", onClick: () => ask(c, "dismiss") },
                    ]}
                  />
                ),
              },
            ]}
          />
        )}
      </QueryState>
    </PageSection>
  );
}

/**
 * Days not read and records not stored. Resolve forgets one, for when it was reloaded by hand;
 * Dismiss hides it until a Sync skips it again for another reason.
 */
export function SourceSkipList({ csrfToken }: { csrfToken: string }) {
  const refresh = useRefreshAdminLists(ADMIN_KEYS.sourceSkips);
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
    onSettled: refresh,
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
        {({ items }) => (
          <AdminFilteredTable
            items={items}
            passes={(s) =>
              (source === "" || s.sourceId === source) &&
              (kind === "" || s.kind === kind) &&
              hasEveryWord(q, s.key, s.reason)
            }
            things="skipped records"
            none="Nothing skipped."
            filterLabel="Filter the skipped records"
            filters={[
              {
                key: "skipSource",
                label: "Source",
                type: "select",
                options: [...new Set(items.map((s) => s.sourceId))]
                  .sort()
                  .map((id) => ({ value: id, label: id })),
              },
              {
                key: "skipKind",
                label: "Kind",
                type: "select",
                options: Object.entries(SKIP_KIND_WORDS).map(([value, label]) => ({
                  value,
                  label,
                })),
              },
              { key: "skipQ", label: "Key or reason", type: "text" },
            ]}
            pageField="skipsPage"
            caption="Skipped by Syncs"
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
                    {SKIP_KIND_WORDS[s.kind]}: {s.reason}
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
                  <RowActions
                    about={`${s.sourceId} ${s.key}`}
                    disabled={act.isPending}
                    actions={[
                      { label: "Resolve", onClick: () => ask(s, "resolve") },
                      { label: "Dismiss", variant: "quiet", onClick: () => ask(s, "dismiss") },
                    ]}
                  />
                ),
              },
            ]}
          />
        )}
      </QueryState>
    </PageSection>
  );
}
