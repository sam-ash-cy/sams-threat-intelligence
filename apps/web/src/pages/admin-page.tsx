import { FIXED_PAGE_TITLES } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useCallback, useRef, useState } from "react";
import { readAdminSession, signInAsAdmin, signOutAdmin } from "../api/admin-session-requests.ts";
import { ApiRequestError, isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { ErrorState, SkeletonPage } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { TextInput } from "../ui/text-input.tsx";
import { AdminCatalogEditor } from "./admin-catalog-editor.tsx";
import { AdminReviewSections } from "./admin-review-sections.tsx";
import { type CatalogDraft, SuggestionQueue } from "./admin-suggestions.tsx";
import { AdminThreatSections } from "./admin-threat-sections.tsx";

const SESSION_KEY = ["admin-session"];

/**
 * `/admin`: the Admin's sign-in, then the Admin area (ADR-0015, ADR-0051).
 * Not linked from the site. Signed in, it shows the review queue, the
 * Sources with "Sync now" and the audit log (admin-review-sections.tsx),
 * Visitors' Suggestions (admin-suggestions.tsx), and the Catalog editor
 * (admin-catalog-editor.tsx).
 */
export function AdminPage() {
  usePageTitle(FIXED_PAGE_TITLES["/admin"]);
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: readAdminSession, retry: false });
  if (session.error) {
    return (
      <ErrorState what="the Admin area" error={session.error} onRetry={() => session.refetch()} />
    );
  }
  if (session.data === undefined) return <SkeletonPage count={1} />;
  return session.data === null ? <AdminSignIn /> : <AdminArea csrfToken={session.data.csrfToken} />;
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
          <p id="admin-sign-in-problem" role="alert" className="text-text-secondary">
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

function AdminArea({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  // Each accepted Suggestion remounts the editor with its draft.
  const [draft, setDraft] = useState<{ n: number; draft: CatalogDraft } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const editorUnsaved = useRef(false);
  const keepUnsaved = useCallback((unsaved: boolean) => {
    editorUnsaved.current = unsaved;
  }, []);
  const mayReplaceEditor = () =>
    !editorUnsaved.current ||
    window.confirm("Replace the unsaved text in the Catalog editor with this Suggestion?");
  const openInEditor = (next: CatalogDraft) => {
    setDraft((d) => ({ n: (d?.n ?? 0) + 1, draft: next }));
    editorRef.current?.scrollIntoView?.();
  };
  const signOut = useMutation({
    mutationFn: () => signOutAdmin(csrfToken),
    onSuccess: () => client.setQueryData(SESSION_KEY, null),
    // Never show the sign-in form while the session may still be live: re-read
    // it, which also picks up a newer CSRF token from a sign-in in another tab.
    onError: () => client.invalidateQueries({ queryKey: SESSION_KEY }),
  });
  return (
    <div className="space-y-4">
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
          <p role="alert" className="text-text-secondary">
            Could not sign out. You are still signed in; try again.
          </p>
        )}
      </PageHeader>
      <SuggestionQueue
        csrfToken={csrfToken}
        onAccepted={openInEditor}
        mayReplaceEditor={mayReplaceEditor}
      />
      <AdminReviewSections csrfToken={csrfToken} />
      <AdminThreatSections csrfToken={csrfToken} />
      <div ref={editorRef}>
        <AdminCatalogEditor
          key={draft?.n ?? 0}
          csrfToken={csrfToken}
          draft={draft?.draft}
          onUnsavedChange={keepUnsaved}
        />
      </div>
    </div>
  );
}
