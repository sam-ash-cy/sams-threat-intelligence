import { ADMIN_SIGN_IN_EVENTS, type AdminSignInEvent, adminSignInQuerySchema } from "@sti/core";
import { useQuery } from "@tanstack/react-query";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import { isSentFilter } from "../api/admin-review-requests.ts";
import { readAdminSignInSummary, readAdminSignIns } from "../api/admin-sign-in-requests.ts";
import { countOf } from "../ui/count-text.ts";
import { Disclosure } from "../ui/disclosure.tsx";
import { FactList } from "../ui/fact-list.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { AdminPagedLog } from "./admin-paged-log.tsx";

const EVENT_WORDS: Record<AdminSignInEvent, string> = {
  "login-success": "Signed in",
  "login-failure": "Wrong password",
  "login-blocked": "Blocked: too many tries",
  logout: "Signed out",
  "session-ended": "Session ended",
};

const isSignInFilter = (key: string, value: string) =>
  isSentFilter(adminSignInQuerySchema, key, value);

const Mono = ({ children }: { children: string }) => <span className="font-mono">{children}</span>;

/**
 * Every sign-in attempt, sign-out and ended session, newest first, a page at a time from
 * the server, with the client's IP, country and browser. Kept 180 days.
 */
export function SignInLog() {
  return (
    <PageSection id="sign-ins" title="Sign-in log">
      <p className="text-text-secondary">
        Every Admin sign-in, failed attempt and sign-out, newest first, kept for 180 days. Only you
        should sign in: a sign-in you do not know is a reason to change the password.
      </p>
      <AdminPagedLog
        queryKey={ADMIN_KEYS.signIns}
        read={readAdminSignIns}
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
        typed="ip"
        isApplied={isSignInFilter}
        what="the sign-in log"
        filterLabel="Filter the sign-in log"
        none="No sign-ins recorded yet."
        noneLeft="No sign-ins pass these filters."
        pageField="signInsPage"
        caption="Sign-in log"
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
                  <span className="text-dense text-text-secondary">{r.failureCount} in a row</span>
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
          <Disclosure summary="All details">
            <FactList
              className="break-all"
              facts={[
                ["Time", r.at.toISOString()],
                ["Browser", r.userAgent ?? "–"],
                ["Languages", r.acceptLanguage ?? "–"],
                ["Request", <Mono key="request">{`${r.method ?? ""} ${r.path ?? "–"}`}</Mono>],
                ["Cloudflare ray", <Mono key="ray">{r.cfRay ?? "–"}</Mono>],
                ["Session", <Mono key="session">{r.sessionRef ?? "–"}</Mono>],
              ]}
            />
          </Disclosure>
        )}
      />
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
          {countOf(failedSince, "failed attempt")}{" "}
          {last === null ? "before this sign-in." : "since your last sign-in."}
        </strong>
      )}
    </div>
  );
}
