import {
  type AdminPossibleMatchList,
  type AdminSourceList,
  adminAuditQuerySchema,
  type MatchDecision,
} from "@sti/core";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type KeyboardEvent, useRef, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  decidePossibleMatch,
  isSentFilter,
  readAdminAudit,
  readAdminSources,
  readMatchDecisions,
  readPossibleMatches,
  startSourceSync,
  undoMatchDecision,
} from "../api/admin-review-requests.ts";
import { isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { DataTable } from "../ui/data-table.tsx";
import { ListFilters, matchesText, useListFilters } from "../ui/list-filters.tsx";
import { isTyping } from "../ui/move-through-rows.ts";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { PAGE_SIZE, PagedRows, Pagination, usePageNumber } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SourceStatus } from "../ui/source-status.tsx";
import { useAfterTyping } from "../ui/use-after-typing.ts";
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
  const { matchProduct: product, matchQ: q } = useListFilters(["matchProduct", "matchQ"]);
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
        {({ items }) => {
          if (items.length === 0) return <EmptyState>No possible Matches to review.</EmptyState>;
          const products = [...new Map(items.map((m) => [m.productSlug, m.productName]))]
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([value, label]) => ({ value, label }));
          const shown = items.filter(
            (m) =>
              (product === "" || m.productSlug === product) &&
              matchesText(q, m.advisoryDisplayId, m.advisoryTitle),
          );
          return (
            <>
              <ListFilters
                label="Filter the possible Matches"
                filters={[
                  { key: "matchProduct", label: "Product", type: "select", options: products },
                  { key: "matchQ", label: "Advisory", type: "text", placeholder: "ID or title" },
                ]}
              />
              {shown.length === 0 ? (
                <EmptyState>No possible Matches pass these filters.</EmptyState>
              ) : (
                <PagedRows items={shown} field="matchesPage" label="Possible Matches">
                  {(rows) => (
                    <DataTable
                      caption="Possible Matches"
                      rows={rows}
                      rowKey={(m) => `${m.advisoryDisplayId} ${m.productSlug}`}
                      rowProps={(m) => ({
                        "data-row": true,
                        tabIndex: 0,
                        "aria-label": `${m.advisoryDisplayId} and ${m.productName}`,
                        onKeyDown: (e) => onRowKey(e, m),
                        className:
                          "border-hairline border-t focus-visible:outline-2 focus-visible:outline-accent",
                      })}
                      columns={[
                        {
                          label: "Advisory",
                          cell: (m) => (
                            <div className="space-y-0.5">
                              <Link
                                to="/advisories/$id"
                                params={{ id: m.advisoryDisplayId }}
                                className={`${linkClass} font-mono`}
                              >
                                {m.advisoryDisplayId}
                              </Link>
                              <p>{m.advisoryTitle}</p>
                            </div>
                          ),
                        },
                        {
                          label: "Product",
                          cell: (m) => (
                            <Link
                              to="/products/$slug"
                              params={{ slug: m.productSlug }}
                              className={linkClass}
                            >
                              {m.productName}
                            </Link>
                          ),
                        },
                        {
                          label: "Why",
                          className: "hidden text-dense text-text-secondary lg:table-cell",
                          cell: (m) => matchReason(m),
                        },
                        {
                          label: "Found",
                          className: "hidden whitespace-nowrap text-dense md:table-cell",
                          cell: (m) => <RelativeTime iso={m.matchedAt.toISOString()} />,
                        },
                        {
                          label: "Decide",
                          hideLabel: true,
                          cell: (m) => {
                            const label = `${m.advisoryDisplayId} and ${m.productName}`;
                            return (
                              <div className="flex flex-wrap justify-end gap-2">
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
                            );
                          },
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

/** The latest decisions, each with Undo: the Match is back in the queue after the next rebuild. */
export function MatchDecisionList({ csrfToken }: { csrfToken: string }) {
  const decisions = useQuery({ queryKey: ADMIN_KEYS.decisions, queryFn: readMatchDecisions });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const { undo } = useMatchActions(csrfToken, setNotice);
  const { decision, decisionQ: q } = useListFilters(["decision", "decisionQ"]);
  return (
    <PageSection id="decided" title="Your decisions">
      <p className="text-text-secondary">
        Undo forgets a decision. The next rebuild, after a Sync, matches it again and puts it back
        in the queue if it is still only possible.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={decisions} what="your decisions">
        {({ items }) => {
          if (items.length === 0) return <EmptyState>No decisions yet.</EmptyState>;
          const shown = items.filter(
            (d) =>
              (decision === "" || d.decision === decision) &&
              matchesText(q, d.advisoryDisplayId, d.productSlug),
          );
          return (
            <>
              <ListFilters
                label="Filter your decisions"
                filters={[
                  {
                    key: "decision",
                    label: "Decision",
                    type: "select",
                    options: [
                      { value: "confirmed", label: "Confirmed" },
                      { value: "rejected", label: "Rejected" },
                    ],
                  },
                  { key: "decisionQ", label: "Advisory or product", type: "text" },
                ]}
              />
              {shown.length === 0 ? (
                <EmptyState>No decisions pass these filters.</EmptyState>
              ) : (
                <PagedRows items={shown} field="decisionsPage" label="Match decisions">
                  {(rows) => (
                    <DataTable
                      caption="Your Match decisions"
                      rows={rows}
                      rowKey={(d) => `${d.advisoryDisplayId} ${d.productSlug}`}
                      columns={[
                        {
                          label: "Decision",
                          className: "font-medium",
                          cell: (d) => (d.decision === "confirmed" ? "Confirmed" : "Rejected"),
                        },
                        {
                          label: "Advisory",
                          cell: (d) => (
                            <Link
                              to="/advisories/$id"
                              params={{ id: d.advisoryDisplayId }}
                              className={`${linkClass} font-mono`}
                            >
                              {d.advisoryDisplayId}
                            </Link>
                          ),
                        },
                        {
                          label: "Product",
                          cell: (d) => (
                            <Link
                              to="/products/$slug"
                              params={{ slug: d.productSlug }}
                              className={linkClass}
                            >
                              {d.productSlug}
                            </Link>
                          ),
                        },
                        {
                          label: "When",
                          className: "hidden whitespace-nowrap text-text-secondary md:table-cell",
                          cell: (d) => <RelativeTime iso={d.decidedAt.toISOString()} />,
                        },
                        {
                          label: "Undo",
                          hideLabel: true,
                          className: "text-right",
                          cell: (d) => (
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

type AdminSource = AdminSourceList["items"][number];
const STATUS_ORDER = ["failing", "needs-key", null, "working"] as const;
/** Failing first, then needing a key, never synced, working; by ID inside each. */
export const byAttention = (a: AdminSource, b: AdminSource) =>
  STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.id.localeCompare(b.id);

const syncLabel = (s: AdminSource) => (s.syncing ? "Syncing" : s.queued ? "Waiting" : "Sync now");

export function SourceHealthList({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const sources = useQuery({
    queryKey: ADMIN_KEYS.sources,
    queryFn: readAdminSources,
    // While a Sync runs or waits, look again every 5 seconds, so its end shows without a reload.
    refetchInterval: (q) => (q.state.data?.items.some((s) => s.syncing || s.queued) ? 5000 : false),
  });
  const [notices, setNotices] = useState<Record<string, ActionNotice>>({});
  const { status } = useListFilters(["status"]);
  const tell = (id: string, notice: ActionNotice) => setNotices((n) => ({ ...n, [id]: notice }));
  const sync = useMutation({
    mutationFn: (sourceId: string) => startSourceSync(csrfToken, sourceId),
    onSuccess: ({ result }, id) =>
      tell(id, {
        done: true,
        text:
          result === "started"
            ? "Sync started. This row updates when it ends."
            : result === "queued"
              ? "Waiting for its turn, as only a few Syncs run together. This row updates when it ends."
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
        Failing ones first. Sync now runs one again as soon as there is room beside the Syncs
        already running; it can run once a minute.
      </p>
      <ListFilters
        label="Filter the data sources"
        filters={[
          {
            key: "status",
            label: "Status",
            type: "select",
            options: [
              { value: "failing", label: "Failing" },
              { value: "needs-key", label: "Needs a key" },
              { value: "never", label: "Never synced" },
              { value: "working", label: "Working" },
            ],
          },
        ]}
      />
      <QueryState query={sources} what="the data sources">
        {({ items }) => {
          const shown = [...items]
            .filter((s) => status === "" || (s.status ?? "never") === status)
            .sort(byAttention);
          if (shown.length === 0) return <EmptyState>No data sources pass this filter.</EmptyState>;
          return (
            <PagedRows items={shown} field="sourcesPage" label="Data sources">
              {(rows) => (
                <DataTable
                  caption="Data sources"
                  rows={rows}
                  rowKey={(s) => s.id}
                  columns={[
                    {
                      label: "Source",
                      cell: (s) => <span className="break-all font-medium font-mono">{s.id}</span>,
                    },
                    { label: "Status", cell: (s) => <SourceStatus status={s.status} /> },
                    {
                      label: "Last worked",
                      className: "hidden text-dense text-text-secondary md:table-cell",
                      cell: (s) => (
                        <>
                          {s.status === "failing" && s.failingSince && (
                            <>
                              Failing since <RelativeTime iso={s.failingSince.toISOString()} />.{" "}
                            </>
                          )}
                          {s.lastSuccessAt ? (
                            <RelativeTime iso={s.lastSuccessAt.toISOString()} />
                          ) : (
                            "Never worked yet."
                          )}
                        </>
                      ),
                    },
                    {
                      label: "Sync",
                      hideLabel: true,
                      className: "text-right",
                      cell: (s) => (
                        <Button
                          loading={sync.isPending && sync.variables === s.id}
                          disabled={s.syncing || s.queued}
                          aria-label={`${syncLabel(s)}: ${s.id}`}
                          onClick={() => sync.mutate(s.id)}
                        >
                          {syncLabel(s)}
                        </Button>
                      ),
                    },
                  ]}
                  detail={(s) => (
                    <div className="space-y-1">
                      {s.status === "failing" && s.lastError !== null && (
                        <p className="break-words font-mono text-dense">{s.lastError}</p>
                      )}
                      <ActionNoticeLine notice={notices[s.id] ?? null} />
                      <SourceTerms source={s} />
                    </div>
                  )}
                />
              )}
            </PagedRows>
          );
        }}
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
  "merge-conflict.resolve": "Resolved a merge conflict",
  "merge-conflict.dismiss": "Dismissed a merge conflict",
  "source-skip.resolve": "Resolved a skipped record",
  "source-skip.dismiss": "Dismissed a skipped record",
  "site.name": "Changed the site name",
  "site.logo": "Changed the site logo",
};

/** Longer before/after JSON is cut here, so a big catalog entry does not flood the page. */
const AUDIT_DETAIL_MAX = 4000;
const auditJson = (value: unknown) => {
  const text = JSON.stringify(value, null, 2) ?? "null";
  return text.length > AUDIT_DETAIL_MAX
    ? `${text.slice(0, AUDIT_DETAIL_MAX)}\n… cut: ${(text.length - AUDIT_DETAIL_MAX).toLocaleString("en")} more characters`
    : text;
};

const AUDIT_FILTERS = ["action", "q", "from", "to"] as const;
const isAuditFilter = (key: string, value: string) =>
  isSentFilter(adminAuditQuerySchema, key, value);

/**
 * The audit log in words, a page at a time from the server, newest first. The filters
 * (action, target text, day range) live in the URL and run on the server, over every row.
 */
export function AuditLog() {
  const filters = useListFilters(AUDIT_FILTERS);
  const page = usePageNumber("auditPage");
  const q = useAfterTyping(filters.q.trim());
  const query = { ...filters, q, offset: (page - 1) * PAGE_SIZE };
  const audit = useQuery({
    queryKey: [...ADMIN_KEYS.audit, query],
    queryFn: () => readAdminAudit(query),
    placeholderData: keepPreviousData,
  });
  const top = useRef<HTMLDivElement>(null);
  const filtered = AUDIT_FILTERS.some((k) => isAuditFilter(k, filters[k]));
  return (
    <PageSection id="audit" title="Audit log">
      <p className="text-text-secondary">Every change made here, newest first.</p>
      <ListFilters
        label="Filter the audit log"
        isApplied={isAuditFilter}
        filters={[
          {
            key: "action",
            label: "Action",
            type: "select",
            options: Object.entries(AUDIT_WORDS).map(([value, label]) => ({ value, label })),
          },
          { key: "q", label: "Target", type: "text", placeholder: "e.g. CVE-2026 or nginx" },
          { key: "from", label: "From", type: "date" },
          { key: "to", label: "To", type: "date" },
        ]}
      />
      <QueryState query={audit} what="the audit log">
        {({ items, total }) => {
          if (total === 0) {
            return (
              <EmptyState>
                {filtered ? "No changes pass these filters." : "No changes yet."}
              </EmptyState>
            );
          }
          return (
            <div ref={top} className="scroll-mt-24 space-y-3">
              <DataTable
                caption="Audit log"
                rows={items}
                rowKey={(e) => String(e.id)}
                columns={[
                  {
                    label: "When",
                    className: "whitespace-nowrap text-dense text-text-secondary",
                    cell: (e) => <RelativeTime iso={e.at.toISOString()} />,
                  },
                  {
                    label: "Action",
                    className: "font-medium",
                    cell: (e) => AUDIT_WORDS[e.action] ?? e.action,
                  },
                  {
                    label: "Target",
                    cell: (e) => <span className="break-all font-mono">{e.target}</span>,
                  },
                ]}
                detail={(e) => (
                  <details className="text-dense">
                    <summary className="cursor-pointer text-text-secondary">
                      Before and after
                    </summary>
                    <pre className="mt-1 max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono">
                      {`Before: ${auditJson(e.before)}\nAfter: ${auditJson(e.after)}`}
                    </pre>
                  </details>
                )}
              />
              <Pagination page={page} total={total} field="auditPage" label="Audit log" top={top} />
            </div>
          );
        }}
      </QueryState>
    </PageSection>
  );
}
