import { ADMIN_PAGE_TITLES, type AdminPagePath } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useBlocker, useLocation } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useCallback, useRef, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import { readAdminSession, signInAsAdmin, signOutAdmin } from "../api/admin-session-requests.ts";
import { ApiRequestError, isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { ErrorState, SkeletonPage } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { TextInput } from "../ui/text-input.tsx";
import { AdminCatalogEditor } from "./admin-catalog-editor.tsx";
import { MergeConflictList, SourceSkipList } from "./admin-merge-conflicts-and-skips.tsx";
import { NeedsAttention } from "./admin-needs-attention.tsx";
import {
  AuditLog,
  MatchDecisionList,
  PossibleMatchQueue,
  SourceHealthList,
} from "./admin-review-sections.tsx";
import { type CatalogDraft, SuggestionQueue } from "./admin-suggestions.tsx";
import { AssessedRelations, ThreatLinkQueue } from "./admin-threat-sections.tsx";
import { ZeroDayLabels } from "./admin-zero-day-labels.tsx";

const SESSION_KEY = ADMIN_KEYS.session;
const auditRoute = getRouteApi("/admin/audit");

/**
 * `/admin` and its pages: the Admin's sign-in, then the Admin area (ADR-0015,
 * ADR-0051). Not linked from the site, never indexed. Signed in, every page
 * has the same header and tabs: Needs attention (`/admin`), Review, Data
 * sources, Catalog, Labels, Audit log. Each page is its own top-level route
 * wrapped in this layout: nesting them under an `/admin` layout route broke
 * the router's types for every other page.
 */
function AdminLayout({ children }: { children: ReactNode }) {
  const path = useLocation({ select: (l) => l.pathname.replace(/\/+$/, "") });
  usePageTitle(ADMIN_PAGE_TITLES[path as AdminPagePath] ?? ADMIN_PAGE_TITLES["/admin"]);
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: readAdminSession, retry: false });
  if (session.error) {
    return (
      <ErrorState what="the Admin area" error={session.error} onRetry={() => session.refetch()} />
    );
  }
  if (session.data === undefined) return <SkeletonPage count={1} />;
  return session.data === null ? (
    <AdminSignIn />
  ) : (
    <AdminArea csrfToken={session.data.csrfToken}>{children}</AdminArea>
  );
}

/** The session's CSRF token, for a page inside `AdminLayout`, which only shows them signed in. */
function useCsrfToken(): string {
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: readAdminSession, retry: false });
  return session.data?.csrfToken ?? "";
}

function AdminSignIn() {
  const client = useQueryClient();
  const [password, setPassword] = useState("");
  const signIn = useMutation({
    mutationFn: signInAsAdmin,
    onSuccess: (session) => client.setQueryData(SESSION_KEY, session),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password !== "") signIn.mutate(password);
  };
  const problem = signIn.error ? signInProblem(signIn.error) : null;
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <PageHeader title="Admin sign-in" />
      <Card as="form" onSubmit={submit} className="space-y-3" aria-label="Admin sign-in">
        <label htmlFor="admin-password" className="block font-medium">
          Password
        </label>
        <TextInput
          id="admin-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          invalid={problem !== null}
          {...(problem ? { "aria-describedby": "admin-sign-in-problem" } : {})}
          onChange={(event) => setPassword(event.target.value)}
        />
        {problem && (
          <p id="admin-sign-in-problem" role="alert" className="font-medium">
            {problem}
          </p>
        )}
        <Button type="submit" loading={signIn.isPending}>
          Sign in
        </Button>
      </Card>
    </div>
  );
}

function signInProblem(error: unknown): string {
  if (isRateLimited(error)) return rateLimitedMessage(error);
  if (error instanceof ApiRequestError && error.status === 401)
    return "That password is not right.";
  return "Could not sign in. Try again.";
}

const TABS: readonly { to: AdminPagePath; label: string }[] = [
  { to: "/admin", label: "Needs attention" },
  { to: "/admin/review", label: "Review" },
  { to: "/admin/sources", label: "Data sources" },
  { to: "/admin/catalog", label: "Catalog" },
  { to: "/admin/labels", label: "Labels" },
  { to: "/admin/audit", label: "Audit log" },
];

function AdminArea({ csrfToken, children }: { csrfToken: string; children: ReactNode }) {
  const client = useQueryClient();
  const signOut = useMutation({
    mutationFn: () => signOutAdmin(csrfToken),
    onSuccess: () => client.setQueryData(SESSION_KEY, null),
    // Never show the sign-in form while the session may still be live: re-read
    // it, which also picks up a newer CSRF token from a sign-in in another tab.
    onError: () => client.invalidateQueries({ queryKey: SESSION_KEY }),
  });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin"
        actions={
          <Button loading={signOut.isPending} onClick={() => signOut.mutate()}>
            Sign out
          </Button>
        }
      >
        <p className="text-text-secondary">You are signed in as the Admin.</p>
        {signOut.isError && (
          <p role="alert" className="font-medium">
            Could not sign out. You are still signed in; try again.
          </p>
        )}
      </PageHeader>
      <nav aria-label="Admin" className="overflow-x-auto border-hairline border-b">
        <ul className="flex gap-1">
          {TABS.map((t) => (
            <li key={t.to}>
              <Link
                to={t.to}
                activeOptions={{ exact: true }}
                className="-mb-px block min-h-control whitespace-nowrap border-transparent border-b-2 px-3 py-1.5 text-text-secondary data-[status=active]:border-text data-[status=active]:font-medium data-[status=active]:text-text"
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}

/** `/admin`: what needs the Admin, with links straight to each queue. */
export function AdminAttentionPage() {
  return (
    <AdminLayout>
      <NeedsAttention />
    </AdminLayout>
  );
}

/** `/admin/review`: every decision waiting, then the Admin's past ones to undo. */
export function AdminReviewPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <div className="space-y-8">
        <PossibleMatchQueue csrfToken={csrfToken} />
        <MatchDecisionList csrfToken={csrfToken} />
        <ThreatLinkQueue csrfToken={csrfToken} />
        <MergeConflictList />
      </div>
    </AdminLayout>
  );
}

/** `/admin/sources`: each data source's health, "Sync now" and terms, then what Syncs skipped. */
export function AdminSourcesPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <div className="space-y-8">
        <SourceHealthList csrfToken={csrfToken} />
        <SourceSkipList />
      </div>
    </AdminLayout>
  );
}

/** `/admin/catalog`: visitors' Suggestions, which an Accept opens in the Catalog editor below. */
export function AdminCatalogPage() {
  const csrfToken = useCsrfToken();
  // Each accepted Suggestion remounts the editor with its draft.
  const [draft, setDraft] = useState<{ n: number; draft: CatalogDraft } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const editorUnsaved = useRef(false);
  const keepUnsaved = useCallback((unsaved: boolean) => {
    editorUnsaved.current = unsaved;
  }, []);
  // Leaving the page (a tab, a link, closing it) would lose the editor's unsaved text.
  useBlocker({
    shouldBlockFn: () =>
      editorUnsaved.current &&
      !window.confirm("Leave the Catalog editor? Its unsaved text is lost."),
    enableBeforeUnload: () => editorUnsaved.current,
  });
  const mayReplaceEditor = () =>
    !editorUnsaved.current ||
    window.confirm("Replace the unsaved text in the Catalog editor with this Suggestion?");
  const openInEditor = (next: CatalogDraft) => {
    setDraft((d) => ({ n: (d?.n ?? 0) + 1, draft: next }));
    editorRef.current?.scrollIntoView?.();
  };
  return (
    <AdminLayout>
      <div className="space-y-8">
        <SuggestionQueue
          csrfToken={csrfToken}
          onAccepted={openInEditor}
          mayReplaceEditor={mayReplaceEditor}
        />
        <div ref={editorRef}>
          <AdminCatalogEditor
            key={draft?.n ?? 0}
            csrfToken={csrfToken}
            draft={draft?.draft}
            onUnsavedChange={keepUnsaved}
          />
        </div>
      </div>
    </AdminLayout>
  );
}

/** `/admin/labels`: the Admin's own statements: zero-day labels with proof, assessed relations. */
export function AdminLabelsPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <div className="space-y-8">
        <ZeroDayLabels csrfToken={csrfToken} />
        <AssessedRelations csrfToken={csrfToken} />
      </div>
    </AdminLayout>
  );
}

/** `/admin/audit`: every Admin change, filtered by `?q=`. */
export function AdminAuditPage() {
  const { q = "" } = auditRoute.useSearch();
  const navigate = auditRoute.useNavigate();
  return (
    <AdminLayout>
      <AuditLog
        q={q}
        onSearch={(next) => void navigate({ search: { q: next || undefined }, replace: true })}
      />
    </AdminLayout>
  );
}
