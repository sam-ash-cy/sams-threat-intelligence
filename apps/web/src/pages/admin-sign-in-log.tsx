import { ADMIN_SIGN_IN_EVENTS, type AdminSignInEvent, adminSignInQuerySchema } from "@sti/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import { isSentFilter } from "../api/admin-review-requests.ts";
import { readAdminSignInSummary, readAdminSignIns } from "../api/admin-sign-in-requests.ts";
import { DataTable } from "../ui/data-table.tsx";
import { ListFilters, useListFilters } from "../ui/list-filters.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { PAGE_SIZE, Pagination, usePageNumber } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { useAfterTyping } from "../ui/use-after-typing.ts";

const EVENT_WORDS: Record<AdminSignInEvent, string> = {
  "login-success": "Signed in",
  "login-failure": "Wrong password",
  "login-blocked": "Blocked: too many tries",
  logout: "Signed out",
  "session-ended": "Session ended",
};

const FILTERS = ["event", "ip", "country", "from", "to"] as const;
const isSignInFilter = (key: string, value: string) =>
  isSentFilter(adminSignInQuerySchema, key, value);

/**
 * Every sign-in attempt, sign-out and ended session, newest first, a page at a time from
 * the server, with the client's IP, country and browser. Kept 180 days.
 */
export function SignInLog() {
  const filters = useListFilters(FILTERS);
  const page = usePageNumber("signInsPage");
  const ip = useAfterTyping(filters.ip.trim());
  const query = { ...filters, ip, offset: (page - 1) * PAGE_SIZE };
  const signIns = useQuery({
    queryKey: [...ADMIN_KEYS.signIns, query],
    queryFn: () => readAdminSignIns(query),
    placeholderData: keepPreviousData,
  });
  const top = useRef<HTMLDivElement>(null);
  const filtered = FILTERS.some((k) => isSignInFilter(k, filters[k]));
  return (
    <PageSection id="sign-ins" title="Sign-in log">
      <p className="text-text-secondary">
        Every Admin sign-in, failed attempt and sign-out, newest first, kept for 180 days. Only you
        should sign in: a sign-in you do not know is a reason to change the password.
      </p>
      <ListFilters
        label="Filter the sign-in log"
        isApplied={isSignInFilter}
        filters={[
          {
            key: "event",
            label: "Event",
            type: "select",
            options: ADMIN_SIGN_IN_EVENTS.map((e) => ({ value: e, label: EVENT_WORDS[e] })),
          },
          { key: "ip", label: "IP address", type: "text", placeholder: "e.g. 203.0.113" },
          { key: "country", label: "Country", type: "text", placeholder: "Two letters, e.g. GB" },
          { key: "from", label: "From", type: "date" },
          { key: "to", label: "To", type: "date" },
        ]}
      />
      <QueryState query={signIns} what="the sign-in log">
        {({ items, total }) =>
          total === 0 ? (
            <EmptyState>
              {filtered ? "No sign-ins pass these filters." : "No sign-ins recorded yet."}
            </EmptyState>
          ) : (
            <div ref={top} className="scroll-mt-24 space-y-3">
              <DataTable
                caption="Sign-in log"
                rows={items}
                rowKey={(r) => String(r.id)}
                columns={[
                  {
                    label: "When",
                    className: "whitespace-nowrap text-dense text-text-secondary",
                    cell: (r) => <RelativeTime iso={r.at.toISOString()} />,
                  },
                  {
                    label: "Event",
                    cell: (r) => (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{EVENT_WORDS[r.event]}</span>
                        {r.newIp && (
                          <span className="rounded-pill border border-warning px-2 font-semibold text-dense text-warning">
                            New IP
                          </span>
                        )}
                        {r.failureCount !== null && (
                          <span className="text-dense text-text-secondary">
                            {r.failureCount} in a row
                          </span>
                        )}
                      </span>
                    ),
                  },
                  {
                    label: "IP address",
                    cell: (r) => <span className="break-all font-mono">{r.ip ?? "–"}</span>,
                  },
                  { label: "Country", cell: (r) => r.country ?? "–" },
                  {
                    label: "Browser",
                    className: "hidden max-w-xs text-dense text-text-secondary lg:table-cell",
                    cell: (r) => (
                      <span className="line-clamp-2 break-all" title={r.userAgent ?? undefined}>
                        {r.userAgent ?? "–"}
                      </span>
                    ),
                  },
                ]}
                detail={(r) => (
                  <details className="text-dense">
                    <summary className="cursor-pointer text-text-secondary">All details</summary>
                    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 break-all">
                      <dt className="text-text-secondary">Time</dt>
                      <dd>{r.at.toISOString()}</dd>
                      <dt className="text-text-secondary">Browser</dt>
                      <dd>{r.userAgent ?? "–"}</dd>
                      <dt className="text-text-secondary">Languages</dt>
                      <dd>{r.acceptLanguage ?? "–"}</dd>
                      <dt className="text-text-secondary">Request</dt>
                      <dd className="font-mono">
                        {r.method ?? ""} {r.path ?? "–"}
                      </dd>
                      <dt className="text-text-secondary">Cloudflare ray</dt>
                      <dd className="font-mono">{r.cfRay ?? "–"}</dd>
                      <dt className="text-text-secondary">Session</dt>
                      <dd className="font-mono">{r.sessionRef ?? "–"}</dd>
                    </dl>
                  </details>
                )}
              />
              <Pagination
                page={page}
                total={total}
                field="signInsPage"
                label="Sign-in log"
                top={top}
              />
            </div>
          )
        }
      </QueryState>
    </PageSection>
  );
}

/** Over every Admin page: when and where the last sign-in was, and failures since then. */
export function LastSignInBanner() {
  const summary = useQuery({ queryKey: ADMIN_KEYS.signInSummary, queryFn: readAdminSignInSummary });
  if (summary.data === undefined) return null;
  const { last, failedSince } = summary.data;
  return (
    <div
      role="status"
      className={`rounded-card border px-4 py-2.5 text-dense bg-surface ${failedSince > 0 ? "border-warning border-l-4" : "border-hairline"}`}
    >
      {last === null ? (
        "This is the first sign-in recorded."
      ) : (
        <>
          Last sign-in: <RelativeTime iso={last.at.toISOString()} /> from{" "}
          <span className="font-mono">{last.ip ?? "an unknown IP"}</span>
          {last.country !== null && <>, {last.country}</>}.
        </>
      )}
      {failedSince > 0 && (
        <strong className="ml-1 font-semibold">
          {failedSince} failed {failedSince === 1 ? "attempt" : "attempts"}{" "}
          {last === null ? "before this sign-in." : "since your last sign-in."}
        </strong>
      )}
    </div>
  );
}
