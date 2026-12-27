import { ADMIN_PAGE_TITLES, type AdminPagePath } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useBlocker,
  useLocation,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import { readAdminSession, signInAsAdmin, signOutAdmin } from "../api/admin-session-requests.ts";
import { ApiRequestError, isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { ErrorState, SkeletonPage } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { TextInput } from "../ui/text-input.tsx";
import { AdminCatalogEditor } from "./admin-catalog-editor.tsx";
import { MergeConflictList, SourceSkipList } from "./admin-merge-conflicts-and-skips.tsx";
import { NeedsAttention, useAdminAttention } from "./admin-needs-attention.tsx";
import {
  AuditLog,
  MatchDecisionList,
  PossibleMatchQueue,
  SourceHealthList,
} from "./admin-review-sections.tsx";
import { LastSignInBanner, SignInLog } from "./admin-sign-in-log.tsx";
import { SiteSettings } from "./admin-site-settings.tsx";
import { type CatalogDraft, SuggestionQueue } from "./admin-suggestions.tsx";
import { AssessedRelations, ThreatLinkQueue } from "./admin-threat-sections.tsx";
import { ZeroDayLabels } from "./admin-zero-day-labels.tsx";

const SESSION_KEY = ADMIN_KEYS.session;
/**
 * `/admin` and its pages: the Admin's sign-in, then the Admin area. Not linked from the site, never
 * indexed. Signed in, every page has the same hero and tabs, one tab per queue. Each page is its
 * own top-level route wrapped in this layout: nesting them under an `/admin` layout route broke
 * the router's types for every other page.
 */
function AdminLayout({ children }: { children: ReactNode }) {
  const path = useLocation({ select: (l) => l.pathname.replace(/\/+$/, "") });
  usePageTitle(ADMIN_PAGE_TITLES[path as AdminPagePath] ?? ADMIN_PAGE_TITLES["/admin"]);
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: readAdminSession, retry: false });
  // Only before the first answer: a later read that fails must not close the page under the
  // Admin, which would lose any text typed in it.
  if (session.error && session.data === undefined) {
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
    onSuccess: (session) => {
      client.setQueryData(SESSION_KEY, session);
      // A new sign-in: the banner must count from it, not show the one before.
      void client.invalidateQueries({ queryKey: ADMIN_KEYS.signInSummary });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password !== "") signIn.mutate(password);
  };
  const problem = signIn.error ? signInProblem(signIn.error) : null;
  return (
    <section
      aria-labelledby="admin-sign-in-title"
      className="-mx-4! -mt-6 max-w-none! bg-navy px-4 py-16 lg:-mx-10! lg:px-10"
    >
      <form
        onSubmit={submit}
        aria-labelledby="admin-sign-in-title"
        className="mx-auto max-w-sm space-y-4 rounded-card bg-surface p-6 text-text shadow-lg"
      >
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-control bg-accent text-on-navy"
        >
          <Lock size={20} />
        </span>
        <div className="space-y-1">
          <h1 id="admin-sign-in-title" className="font-semibold text-heading">
            Admin sign-in
          </h1>
          <p className="text-text-secondary">Only the site's admin can sign in here.</p>
        </div>
        <div className="space-y-1">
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
        </div>
        {problem && (
          <p id="admin-sign-in-problem" role="alert" className="font-medium">
            {problem}
          </p>
        )}
        <Button type="submit" variant="primary" loading={signIn.isPending}>
          Sign in
        </Button>
      </form>
    </section>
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
  { to: "/admin/suggestions", label: "Suggestions" },
  { to: "/admin/catalog", label: "Catalogue" },
  { to: "/admin/matches", label: "Possible matches" },
  { to: "/admin/conflicts", label: "Merge conflicts" },
  { to: "/admin/labels", label: "Zero-day labels" },
  { to: "/admin/threats", label: "Threat relations" },
  { to: "/admin/sources", label: "Data sources" },
  { to: "/admin/audit", label: "Audit log" },
  { to: "/admin/sign-ins", label: "Sign-in log" },
  { to: "/admin/settings", label: "Site name and logo" },
];

// Set by a tab click and read when the new tab's page mounts, so only a tab click moves focus.
let focusAfterTabClick = false;

const shown = (n: number | undefined) => n ?? "–";

function AdminArea({ csrfToken, children }: { csrfToken: string; children: ReactNode }) {
  const client = useQueryClient();
  const signOut = useMutation({
    mutationFn: () => signOutAdmin(csrfToken),
    onSuccess: () => client.setQueryData(SESSION_KEY, null),
    // Never show the sign-in form while the session may still be live: re-read
    // it, which also picks up a newer CSRF token from a sign-in in another tab.
    onError: () => client.invalidateQueries({ queryKey: SESSION_KEY }),
  });
  const { loaded, waiting, counts } = useAdminAttention();
  const content = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // Each tab is its own lazily loaded route: load them all now, so a tab click never shows a
  // loading screen that shortens the page and scrolls it.
  useEffect(() => {
    for (const t of TABS) void router.loadRouteChunk(router.routesByPath[t.to]);
  }, [router]);
  // Each tab is a new page that mounts this area again: move focus to its first heading, for
  // screen readers, without scrolling.
  useEffect(() => {
    if (!focusAfterTabClick) return;
    focusAfterTabClick = false;
    const heading = content.current?.querySelector<HTMLElement>("h2");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, []);
  const stats: HeroStat[] = [
    { label: "Possible matches", value: shown(counts.matches), link: { to: "/admin/matches" } },
    { label: "Suggestions", value: shown(counts.suggestions), link: { to: "/admin/suggestions" } },
    {
      label: "Merge conflicts",
      value: shown(counts.conflicts),
      link: { to: "/admin/conflicts" },
      ...(counts.conflicts ? { tone: "amber" as const } : {}),
    },
    {
      label: "Sources with a problem",
      value: shown(counts.failing),
      link: { to: "/admin/sources" },
      ...(counts.failing ? { tone: "red" as const } : {}),
    },
  ];
  return (
    <>
      <PageHero
        eyebrow="Admin"
        title={
          !loaded
            ? "Checking what needs your attention."
            : waiting === 0
              ? "Nothing needs your attention."
              : `${waiting} ${waiting === 1 ? "thing needs" : "things need"} your attention.`
        }
        description="You are signed in as the Admin."
        art={<HeroArt glyph="gear" />}
        actions={
          <Button variant="on-dark" loading={signOut.isPending} onClick={() => signOut.mutate()}>
            Sign out
          </Button>
        }
        stats={stats}
      >
        {signOut.isError && (
          <p role="alert" className="font-medium">
            Could not sign out. You are still signed in; try again.
          </p>
        )}
      </PageHero>
      {/* No scroll anchoring: a tab swaps the content under the tabs, and Chrome would scroll
          to keep some removed row in place. */}
      <div className="space-y-6 [overflow-anchor:none]">
        <nav aria-label="Admin" className="overflow-x-auto border-hairline border-b">
          <ul className="flex gap-1">
            {TABS.map((t) => (
              <li key={t.to}>
                <Link
                  to={t.to}
                  activeOptions={{ exact: true }}
                  resetScroll={false}
                  onClick={() => {
                    focusAfterTabClick = true;
                  }}
                  className="-mb-px block min-h-control whitespace-nowrap border-transparent border-b-2 px-3 py-1.5 text-text-secondary data-[status=active]:border-text data-[status=active]:font-medium data-[status=active]:text-text"
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <LastSignInBanner />
        {/* At least a screen tall, so a tab whose list is still loading never shortens the page
            and moves the tabs. */}
        <div ref={content} className="min-h-screen">
          {children}
        </div>
      </div>
    </>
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

/** `/admin/suggestions`: visitors' Suggestions; Accept opens the draft in the Catalogue tab. */
export function AdminSuggestionsPage() {
  const csrfToken = useCsrfToken();
  const navigate = useNavigate();
  const openInEditor = (draft: CatalogDraft) =>
    void navigate({ to: "/admin/catalog", state: { catalogDraft: { n: Date.now(), draft } } });
  return (
    <AdminLayout>
      <SuggestionQueue csrfToken={csrfToken} onAccepted={openInEditor} />
    </AdminLayout>
  );
}

/** `/admin/catalog`: the Catalog editor, opened on an accepted Suggestion's draft if there is one. */
export function AdminCatalogPage() {
  const csrfToken = useCsrfToken();
  const navigate = useNavigate();
  const fromHistory = useRouterState({ select: (r) => r.location.state.catalogDraft });
  const [opened] = useState(fromHistory);
  // Take the draft once: history state survives a reload and Back, and must not reopen it.
  useEffect(() => {
    if (opened)
      void navigate({ to: "/admin/catalog", replace: true, state: {}, ignoreBlocker: true });
  }, [opened, navigate]);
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
  return (
    <AdminLayout>
      <AdminCatalogEditor
        key={opened?.n ?? 0}
        csrfToken={csrfToken}
        draft={opened?.draft}
        onUnsavedChange={keepUnsaved}
      />
    </AdminLayout>
  );
}

/** `/admin/matches`: possible Matches waiting, then the Admin's past decisions to undo. */
export function AdminMatchesPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <div className="space-y-8">
        <PossibleMatchQueue csrfToken={csrfToken} />
        <MatchDecisionList csrfToken={csrfToken} />
      </div>
    </AdminLayout>
  );
}

/** `/admin/conflicts`: CVE IDs the rebuild would not merge, to resolve or dismiss. */
export function AdminConflictsPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <MergeConflictList csrfToken={csrfToken} />
    </AdminLayout>
  );
}

/** `/admin/labels`: the Admin's zero-day labels, each with its proof. */
export function AdminLabelsPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <ZeroDayLabels csrfToken={csrfToken} />
    </AdminLayout>
  );
}

/** `/admin/threats`: threat profile mentions to review, then the Admin's assessed relations. */
export function AdminThreatsPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <div className="space-y-8">
        <ThreatLinkQueue csrfToken={csrfToken} />
        <AssessedRelations csrfToken={csrfToken} />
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
        <SourceSkipList csrfToken={csrfToken} />
      </div>
    </AdminLayout>
  );
}

/** `/admin/settings`: the site's name and logo. */
export function AdminSettingsPage() {
  const csrfToken = useCsrfToken();
  return (
    <AdminLayout>
      <SiteSettings csrfToken={csrfToken} />
    </AdminLayout>
  );
}

/** `/admin/audit`: every Admin change, a page at a time, filtered in the URL. */
export function AdminAuditPage() {
  return (
    <AdminLayout>
      <AuditLog />
    </AdminLayout>
  );
}

/** `/admin/sign-ins`: every Admin sign-in, failed attempt and sign-out, with IP and browser. */
export function AdminSignInsPage() {
  return (
    <AdminLayout>
      <SignInLog />
    </AdminLayout>
  );
}
