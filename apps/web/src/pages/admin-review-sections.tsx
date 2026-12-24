import type { MatchDecision } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  decidePossibleMatch,
  readAdminAudit,
  readAdminSources,
  readMatchDecisions,
  readPossibleMatches,
  startSourceSync,
  undoMatchDecision,
} from "../api/admin-review-requests.ts";
import { isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SourceStatus } from "../ui/source-status.tsx";
import { MergeConflictList, SourceSkipList } from "./admin-merge-conflicts-and-skips.tsx";
import { ZeroDayLabels } from "./admin-zero-day-labels.tsx";

const MATCHES_KEY = ["admin", "review", "matches"];
const DECISIONS_KEY = ["admin", "review", "decisions"];
const SOURCES_KEY = ["admin", "sources"];
const AUDIT_KEY = ["admin", "audit"];

/**
 * The Admin area's review queue, Sources with "Sync now" and their terms, and
 * audit log (ADR-0051, ADR-0063, ADR-0043). Every write sends the session's CSRF token.
 */
export function AdminReviewSections({ csrfToken }: { csrfToken: string }) {
  return (
    <div className="space-y-6">
      <PossibleMatchQueue csrfToken={csrfToken} />
      <MatchDecisionList csrfToken={csrfToken} />
      <ZeroDayLabels csrfToken={csrfToken} />
      <MergeConflictList />
      <SourceSkipList />
      <SourceHealthList csrfToken={csrfToken} />
      <AuditLog />
    </div>
  );
}

function PossibleMatchQueue({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const matches = useQuery({ queryKey: MATCHES_KEY, queryFn: readPossibleMatches });
  const decide = useMutation({
    mutationFn: (body: {
      advisoryDisplayId: string;
      productSlug: string;
      decision: MatchDecision;
    }) => decidePossibleMatch(csrfToken, body),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: MATCHES_KEY });
      void client.invalidateQueries({ queryKey: DECISIONS_KEY });
      void client.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });
  return (
    <PageSection title="Review queue: possible Matches">
      {decide.isError && (
        <p role="alert" className="text-text-secondary">
          Could not save that decision. It may already be decided; the list is reloaded.
        </p>
      )}
      <QueryState query={matches} what="the review queue">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No possible Matches to review.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((m) => {
                const key = { advisoryDisplayId: m.advisoryDisplayId, productSlug: m.productSlug };
                const label = `${m.advisoryDisplayId} and ${m.productName}`;
                return (
                  <li
                    key={`${m.advisoryDisplayId} ${m.productSlug}`}
                    className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        {m.advisoryDisplayId} · {m.productName}
                      </div>
                      <div className="truncate text-text-secondary">{m.advisoryTitle}</div>
                    </div>
                    <Button
                      disabled={decide.isPending}
                      aria-label={`Confirm ${label}`}
                      onClick={() => decide.mutate({ ...key, decision: "confirmed" })}
                    >
                      Confirm
                    </Button>
                    <Button
                      disabled={decide.isPending}
                      aria-label={`Reject ${label}`}
                      onClick={() => decide.mutate({ ...key, decision: "rejected" })}
                    >
                      Reject
                    </Button>
                  </li>
                );
              })}
            </Card>
          )
        }
      </QueryState>
    </PageSection>
  );
}

/** The latest decisions, each with Undo: the Match is back in the queue after the next rebuild. */
function MatchDecisionList({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const decisions = useQuery({ queryKey: DECISIONS_KEY, queryFn: readMatchDecisions });
  const undo = useMutation({
    mutationFn: (body: { advisoryDisplayId: string; productSlug: string }) =>
      undoMatchDecision(csrfToken, body),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: MATCHES_KEY });
      void client.invalidateQueries({ queryKey: DECISIONS_KEY });
      void client.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });
  return (
    <PageSection title="Decided Matches">
      <p className="text-text-secondary">
        An undone Match is matched again by the next rebuild, after a Sync, and comes back to the
        queue if it is still possible.
      </p>
      {undo.isError && (
        <p role="alert" className="text-text-secondary">
          Could not undo that decision. It may already be undone; the list is reloaded.
        </p>
      )}
      <QueryState query={decisions} what="the decided Matches">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No decisions yet.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((d) => (
                <li
                  key={`${d.advisoryDisplayId} ${d.productSlug}`}
                  className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">
                      {d.advisoryDisplayId} · {d.productSlug}
                    </span>{" "}
                    <span className="text-text-secondary">
                      {d.decision} <RelativeTime iso={d.decidedAt.toISOString()} />
                    </span>
                  </div>
                  <Button
                    disabled={undo.isPending}
                    aria-label={`Undo ${d.advisoryDisplayId} and ${d.productSlug}`}
                    onClick={() =>
                      undo.mutate({
                        advisoryDisplayId: d.advisoryDisplayId,
                        productSlug: d.productSlug,
                      })
                    }
                  >
                    Undo
                  </Button>
                </li>
              ))}
            </Card>
          )
        }
      </QueryState>
    </PageSection>
  );
}

function SourceHealthList({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const sources = useQuery({ queryKey: SOURCES_KEY, queryFn: readAdminSources });
  const [notice, setNotice] = useState<string | null>(null);
  const sync = useMutation({
    mutationFn: (sourceId: string) => startSourceSync(csrfToken, sourceId),
    onSuccess: ({ result }, sourceId) =>
      setNotice(
        result === "started"
          ? `Sync of ${sourceId} started. Its health updates here when it ends.`
          : `${sourceId} is already syncing.`,
      ),
    onError: (error, sourceId) =>
      setNotice(
        isRateLimited(error) ? rateLimitedMessage(error) : `Could not start a Sync of ${sourceId}.`,
      ),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: SOURCES_KEY });
      void client.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });
  const needsReview = sources.data?.items.filter((s) => s.terms?.review !== "reviewed") ?? [];
  return (
    <PageSection title="Sources">
      {needsReview.length > 0 && (
        <p className="text-text-secondary">
          Terms need a review: {needsReview.map((s) => s.id).join(", ")}.
        </p>
      )}
      {notice && (
        <p role="status" className="text-text-secondary">
          {notice}
        </p>
      )}
      <QueryState query={sources} what="the Sources">
        {({ items }) => (
          <Card as="ul" className="divide-y divide-hairline">
            {items.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-medium">{s.id}</div>
                  <div className="flex flex-wrap gap-x-3 text-text-secondary">
                    <SourceStatus status={s.status} />
                    {s.status === "failing" && s.failingSince && (
                      <span>
                        failing since <RelativeTime iso={s.failingSince.toISOString()} />
                      </span>
                    )}
                    {s.lastSuccessAt && (
                      <span>
                        last success <RelativeTime iso={s.lastSuccessAt.toISOString()} />
                      </span>
                    )}
                  </div>
                  <div className="text-text-secondary">
                    {s.terms === null
                      ? "terms: not run any more"
                      : `terms ${s.terms.review}, read ${s.terms.reviewedAt} · store ${s.terms.store} · display ${s.terms.display} · redistribute ${s.terms.redistribute} · commercial ${s.terms.commercial}`}
                  </div>
                  {s.status === "failing" && s.lastError !== null && (
                    <div className="text-text-secondary">{s.lastError}</div>
                  )}
                </div>
                <Button
                  loading={sync.isPending && sync.variables === s.id}
                  disabled={s.syncing}
                  aria-label={`Sync ${s.id} now`}
                  onClick={() => sync.mutate(s.id)}
                >
                  {s.syncing ? "Syncing" : "Sync now"}
                </Button>
              </li>
            ))}
          </Card>
        )}
      </QueryState>
    </PageSection>
  );
}

function AuditLog() {
  const audit = useQuery({ queryKey: AUDIT_KEY, queryFn: readAdminAudit });
  return (
    <PageSection title="Audit log">
      <QueryState query={audit} what="the audit log">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No Admin changes yet.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((entry) => (
                <li key={entry.id} className="flex flex-wrap gap-3 py-3 first:pt-0 last:pb-0">
                  <RelativeTime iso={entry.at.toISOString()} />
                  <span className="font-medium">{entry.action}</span>
                  <span>{entry.target}</span>
                  <span className="text-text-secondary">{JSON.stringify(entry.after)}</span>
                </li>
              ))}
            </Card>
          )
        }
      </QueryState>
    </PageSection>
  );
}
