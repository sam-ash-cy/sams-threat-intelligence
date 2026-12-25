import type { AdminPossibleMatchList, AdminSourceList, MatchDecision } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type KeyboardEvent, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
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
import { isTyping } from "../ui/move-through-rows.ts";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { PagedRows } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SourceStatus } from "../ui/source-status.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";

/**
 * The Admin's possible Matches with Undo, the Sources with "Sync now" and their
 * terms, and the audit log. Every write sends
 * the session's CSRF token.
 */

type Pair = { advisoryDisplayId: string; productSlug: string };
type PossibleMatch = AdminPossibleMatchList["items"][number];

const linkClass = "font-medium text-accent";

/** Confirm or reject one pair, and undo it: shared by the queue and the decided list. */
function useMatchActions(csrfToken: string, setNotice: (n: ActionNotice | null) => void) {
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ADMIN_KEYS.matches });
    void client.invalidateQueries({ queryKey: ADMIN_KEYS.decisions });
    void client.invalidateQueries({ queryKey: ADMIN_KEYS.audit });
  };
  const undo = useMutation({
    mutationFn: (pair: Pair) => undoMatchDecision(csrfToken, pair),
    onSuccess: (_, p) =>
      setNotice({
        done: true,
        text: `Undone: ${p.advisoryDisplayId} and ${p.productSlug}. It comes back to the queue after the next rebuild, if it still matches.`,
      }),
    onError: () =>
      setNotice({
        done: false,
        text: "Could not undo that decision. It may already be undone; the list is reloaded.",
      }),
    onSettled: refresh,
  });
  const decide = useMutation({
    mutationFn: (body: Pair & { decision: MatchDecision }) => decidePossibleMatch(csrfToken, body),
    onSuccess: (_, { decision, ...pair }) =>
      setNotice({
        done: true,
        text: `${decision === "confirmed" ? "Confirmed" : "Rejected"}: ${pair.advisoryDisplayId} and ${pair.productSlug}.`,
        undo: () => undo.mutate(pair),
      }),
    onError: () =>
      setNotice({
        done: false,
        text: "Could not save that decision. It may already be decided; the list is reloaded.",
      }),
    onSettled: refresh,
  });
  return { decide, undo };
}

/** Why a possible Match is in the queue, in words. */
function matchReason(m: PossibleMatch): string {
  return m.matchedKeyword === null
    ? `Matched by a keyword of ${m.productName} that is no longer in the catalog.`
    : `The Advisory's text has "${m.matchedKeyword}", a keyword of ${m.productName}. A keyword alone is not proof, so it waits for you.`;
}

export function PossibleMatchQueue({ csrfToken }: { csrfToken: string }) {
  const matches = useQuery({ queryKey: ADMIN_KEYS.matches, queryFn: readPossibleMatches });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const { decide } = useMatchActions(csrfToken, setNotice);
  const decideRow = (m: PossibleMatch, decision: MatchDecision) =>
    decide.mutate({ advisoryDisplayId: m.advisoryDisplayId, productSlug: m.productSlug, decision });
  // On a focused row: c confirms, x rejects. j and k move between rows (useJkRowKeys).
  const onRowKey = (event: KeyboardEvent<HTMLElement>, m: PossibleMatch) => {
    if (event.target !== event.currentTarget || isTyping(event.target) || decide.isPending) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "c") decideRow(m, "confirmed");
    else if (event.key === "x") decideRow(m, "rejected");
    else return;
    event.preventDefault();
    // Keep the keyboard in the list: the next row takes this one's place.
    const next =
      event.currentTarget.nextElementSibling ?? event.currentTarget.previousElementSibling;
    (next as HTMLElement | null)?.focus();
  };
  return (
    <PageSection id="matches" title="Possible Matches">
      <p className="text-text-secondary">
        An Advisory and a tracked product joined only by a keyword. Confirm shows it on the product;
        Reject drops it. Keys: j and k move, c confirms, x rejects.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={matches} what="the possible Matches">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No possible Matches to review.</EmptyState>
          ) : (
            <PagedRows items={items} field="matchesPage" label="Possible Matches">
              {(rows) => (
                <Card as="ul" className="divide-y divide-hairline">
                  {rows.map((m) => {
                    const label = `${m.advisoryDisplayId} and ${m.productName}`;
                    return (
                      <li
                        key={`${m.advisoryDisplayId} ${m.productSlug}`}
                        data-row
                        // biome-ignore lint/a11y/noNoninteractiveTabindex: the row takes focus so c and x can decide it.
                        tabIndex={0}
                        aria-label={label}
                        onKeyDown={(e) => onRowKey(e, m)}
                        className="flex flex-wrap items-start gap-3 rounded-control py-3 first:pt-0 last:pb-0 focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div>
                            <Link
                              to="/advisories/$id"
                              params={{ id: m.advisoryDisplayId }}
                              className={`${linkClass} font-mono`}
                            >
                              {m.advisoryDisplayId}
                            </Link>{" "}
                            and{" "}
                            <Link
                              to="/products/$slug"
                              params={{ slug: m.productSlug }}
                              className={linkClass}
                            >
                              {m.productName}
                            </Link>
                          </div>
                          <p>{m.advisoryTitle}</p>
                          <p className="text-dense text-text-secondary">
                            {matchReason(m)} Found <RelativeTime iso={m.matchedAt.toISOString()} />.
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            disabled={decide.isPending}
                            aria-label={`Confirm ${label}`}
                            onClick={() => decideRow(m, "confirmed")}
                          >
                            Confirm
                          </Button>
                          <Button
                            disabled={decide.isPending}
                            aria-label={`Reject ${label}`}
                            onClick={() => decideRow(m, "rejected")}
                          >
                            Reject
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </Card>
              )}
            </PagedRows>
          )
        }
      </QueryState>
    </PageSection>
  );
}

/** The latest decisions, each with Undo: the Match is back in the queue after the next rebuild. */
export function MatchDecisionList({ csrfToken }: { csrfToken: string }) {
  const decisions = useQuery({ queryKey: ADMIN_KEYS.decisions, queryFn: readMatchDecisions });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const { undo } = useMatchActions(csrfToken, setNotice);
  return (
    <PageSection id="decided" title="Your decisions">
      <p className="text-text-secondary">
        Undo forgets a decision. The next rebuild, after a Sync, matches it again and puts it back
        in the queue if it is still only possible.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={decisions} what="your decisions">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No decisions yet.</EmptyState>
          ) : (
            <PagedRows items={items} field="decisionsPage" label="Match decisions">
              {(rows) => (
                <Card as="ul" className="divide-y divide-hairline">
                  {rows.map((d) => (
                    <li
                      key={`${d.advisoryDisplayId} ${d.productSlug}`}
                      className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-medium">
                          {d.decision === "confirmed" ? "Confirmed" : "Rejected"}
                        </span>{" "}
                        <Link
                          to="/advisories/$id"
                          params={{ id: d.advisoryDisplayId }}
                          className={`${linkClass} font-mono`}
                        >
                          {d.advisoryDisplayId}
                        </Link>{" "}
                        and{" "}
                        <Link
                          to="/products/$slug"
                          params={{ slug: d.productSlug }}
                          className={linkClass}
                        >
                          {d.productSlug}
                        </Link>{" "}
                        <span className="text-text-secondary">
                          <RelativeTime iso={d.decidedAt.toISOString()} />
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
              )}
            </PagedRows>
          )
        }
      </QueryState>
    </PageSection>
  );
}

type AdminSource = AdminSourceList["items"][number];
const STATUS_ORDER = ["failing", "needs-key", null, "working"] as const;
/** Failing first, then needing a key, never synced, working; by ID inside each. */
export const byAttention = (a: AdminSource, b: AdminSource) =>
  STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.id.localeCompare(b.id);

export function SourceHealthList({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const sources = useQuery({
    queryKey: ADMIN_KEYS.sources,
    queryFn: readAdminSources,
    // While a Sync runs, look again every 5 seconds, so its end shows without a reload.
    refetchInterval: (q) => (q.state.data?.items.some((s) => s.syncing) ? 5000 : false),
  });
  const [notices, setNotices] = useState<Record<string, ActionNotice>>({});
  const tell = (id: string, notice: ActionNotice) => setNotices((n) => ({ ...n, [id]: notice }));
  const sync = useMutation({
    mutationFn: (sourceId: string) => startSourceSync(csrfToken, sourceId),
    onSuccess: ({ result }, id) =>
      tell(id, {
        done: true,
        text:
          result === "started"
            ? "Sync started. This row updates when it ends."
            : "It is already syncing. This row updates when it ends.",
      }),
    onError: (error, id) =>
      tell(id, {
        done: false,
        text: isRateLimited(error)
          ? rateLimitedMessage(error)
          : "Could not start a Sync. Try again.",
      }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ADMIN_KEYS.sources });
      void client.invalidateQueries({ queryKey: ADMIN_KEYS.audit });
    },
  });
  return (
    <PageSection id="sources" title="Data sources">
      <p className="text-text-secondary">
        Failing ones first. Sync now runs one again at once; it can run once a minute.
      </p>
      <QueryState query={sources} what="the data sources">
        {({ items }) => (
          <Card as="ul" className="divide-y divide-hairline">
            {[...items].sort(byAttention).map((s) => (
              <li key={s.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-3">
                      <span className="break-all font-medium font-mono">{s.id}</span>
                      <SourceStatus status={s.status} />
                    </div>
                    <p className="text-dense text-text-secondary">
                      {s.status === "failing" && s.failingSince && (
                        <>
                          Failing since <RelativeTime iso={s.failingSince.toISOString()} />.{" "}
                        </>
                      )}
                      {s.lastSuccessAt ? (
                        <>
                          Last worked <RelativeTime iso={s.lastSuccessAt.toISOString()} />.
                        </>
                      ) : (
                        "Never worked yet."
                      )}
                    </p>
                    {s.status === "failing" && s.lastError !== null && (
                      <p className="break-words font-mono text-dense">{s.lastError}</p>
                    )}
                  </div>
                  <Button
                    loading={sync.isPending && sync.variables === s.id}
                    disabled={s.syncing}
                    aria-label={`${s.syncing ? "Syncing" : "Sync now"}: ${s.id}`}
                    onClick={() => sync.mutate(s.id)}
                  >
                    {s.syncing ? "Syncing" : "Sync now"}
                  </Button>
                </div>
                <ActionNoticeLine notice={notices[s.id] ?? null} />
                <SourceTerms source={s} />
              </li>
            ))}
          </Card>
        )}
      </QueryState>
    </PageSection>
  );
}

/** A Source's terms, folded: the summary says whether they need a review. */
function SourceTerms({ source: s }: { source: AdminSource }) {
  if (s.terms === null) {
    return <p className="text-dense text-text-secondary">Not run any more, so no terms.</p>;
  }
  const t = s.terms;
  const needsReview = t.review !== "reviewed";
  return (
    <details className="text-dense">
      <summary className="cursor-pointer text-text-secondary">
        {needsReview ? `Terms need a review (${t.review})` : `Terms reviewed ${t.reviewedAt}`}
      </summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-text-secondary">Store</dt>
        <dd>{t.store}</dd>
        <dt className="text-text-secondary">Display</dt>
        <dd>{t.display}</dd>
        <dt className="text-text-secondary">Redistribute</dt>
        <dd>{t.redistribute}</dd>
        <dt className="text-text-secondary">Commercial use</dt>
        <dd>{t.commercial}</dd>
        <dt className="text-text-secondary">Last read</dt>
        <dd>{t.reviewedAt}</dd>
      </dl>
    </details>
  );
}

const AUDIT_WORDS: Record<string, string> = {
  "match.decide": "Decided a possible Match",
  "match.undo": "Undid a Match decision",
  "source.sync": "Started a Sync",
  "catalog.save": "Saved catalog entries",
  "catalog.delete": "Deleted a catalog entry",
  "suggestion.decide": "Decided a Suggestion",
  "threat-link.decide": "Decided a threat profile mention",
  "threat-relation.assess": "Saved an assessed relation",
  "threat-relation.remove": "Removed an assessed relation",
  "zero-day.set": "Set a zero-day label",
  "zero-day.remove": "Removed a zero-day label",
};

/** The audit log in words; `q` filters by action or target, and lives in the URL. */
export function AuditLog({ q, onSearch }: { q: string; onSearch: (q: string) => void }) {
  const audit = useQuery({ queryKey: ADMIN_KEYS.audit, queryFn: readAdminAudit });
  const needle = q.trim().toLowerCase();
  return (
    <PageSection id="audit" title="Audit log">
      <p className="text-text-secondary">
        The latest 100 changes made here, newest first. The filter searches only these.
      </p>
      <SearchInput
        aria-label="Filter the audit log"
        placeholder="Filter by what or which, e.g. zero-day or CVE-2026"
        value={q}
        onChange={(e) => onSearch(e.target.value)}
      />
      <QueryState query={audit} what="the audit log">
        {({ items }) => {
          const shown = items.filter((e) =>
            `${AUDIT_WORDS[e.action] ?? e.action} ${e.action} ${e.target}`
              .toLowerCase()
              .includes(needle),
          );
          if (items.length === 0) return <EmptyState>No changes yet.</EmptyState>;
          if (shown.length === 0) return <EmptyState>No changes match "{q}".</EmptyState>;
          return (
            <PagedRows items={shown} field="auditPage" label="Audit log">
              {(rows) => (
                <Card as="ul" className="divide-y divide-hairline">
                  {rows.map((entry) => (
                    <li key={entry.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <span className="font-medium">
                          {AUDIT_WORDS[entry.action] ?? entry.action}
                        </span>
                        <span className="break-all font-mono">{entry.target}</span>
                        <span className="text-dense text-text-secondary">
                          <RelativeTime iso={entry.at.toISOString()} />
                        </span>
                      </div>
                      <details className="text-dense">
                        <summary className="cursor-pointer text-text-secondary">
                          Before and after
                        </summary>
                        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words font-mono">
                          {`Before: ${JSON.stringify(entry.before, null, 2)}\nAfter: ${JSON.stringify(entry.after, null, 2)}`}
                        </pre>
                      </details>
                    </li>
                  ))}
                </Card>
              )}
            </PagedRows>
          );
        }}
      </QueryState>
    </PageSection>
  );
}
