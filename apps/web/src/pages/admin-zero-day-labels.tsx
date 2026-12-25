import { adminZeroDayLabelRequestSchema } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  readZeroDayLabels,
  removeZeroDayLabel,
  setZeroDayLabel,
} from "../api/admin-review-requests.ts";
import { ApiRequestError } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { PagedRows } from "../ui/pagination.tsx";
import { TextInput } from "../ui/text-input.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";

const LABELS_KEY = ADMIN_KEYS.zeroDays;
const AUDIT_KEY = ADMIN_KEYS.audit;
const EMPTY = { advisoryDisplayId: "", proofUrl: "", statedBy: "", statedOn: "" };

/**
 * Zero-day labels: the Admin sets "Exploited before a fix" on an
 * Advisory, only with an https link to the vendor's or CISA's statement, who
 * made it and when. Shown on the Advisory page with that link.
 */
export function ZeroDayLabels({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const labels = useQuery({ queryKey: LABELS_KEY, queryFn: readZeroDayLabels });
  const [form, setForm] = useState(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: LABELS_KEY });
    void client.invalidateQueries({ queryKey: AUDIT_KEY });
  };
  const set = useMutation({
    mutationFn: (body: typeof EMPTY) => setZeroDayLabel(csrfToken, body),
    onSuccess: (_, body) => {
      setForm(EMPTY);
      // Set replaces an existing label; Undo (a remove) would lose the old proof, so only a new one gets it.
      const replaced = labels.data?.items.some(
        (l) => l.advisoryDisplayId.toUpperCase() === body.advisoryDisplayId.toUpperCase(),
      );
      setNotice({
        done: true,
        text: `Labelled ${body.advisoryDisplayId} as exploited before a fix. It shows on the Advisory now.`,
        undo: replaced ? undefined : () => remove.mutate(body.advisoryDisplayId),
      });
    },
    onError: (error) =>
      setProblem(
        error instanceof ApiRequestError && error.status === 404
          ? "No Advisory has that display ID."
          : "Could not save that label.",
      ),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeZeroDayLabel(csrfToken, id),
    onSuccess: (_, id) => setNotice({ done: true, text: `Label removed from ${id}.` }),
    onError: () =>
      setNotice({
        done: false,
        text: "Could not remove that label. It may already be removed; the list is reloaded.",
      }),
    onSettled: refresh,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = adminZeroDayLabelRequestSchema.safeParse(form);
    if (!body.success) {
      setProblem("Give a display ID, an https proof link, who said it and the date.");
      return;
    }
    setProblem(null);
    set.mutate(body.data);
  };
  const field = (
    name: keyof typeof EMPTY,
    label: string,
    placeholder?: string,
    type: "text" | "url" | "date" = "text",
  ) => (
    <label className="min-w-0 flex-1 basis-48 space-y-1">
      <span className="block font-medium">{label}</span>
      <TextInput
        required
        type={type}
        {...(placeholder ? { placeholder } : {})}
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
      />
    </label>
  );

  return (
    <PageSection id="zero-days" title="Zero-day labels">
      <p className="text-text-secondary">
        Marks an Advisory "Exploited before a fix". Only with a public https link where the vendor
        or CISA says so, who said it, and when.
      </p>
      <Card as="form" onSubmit={submit} className="space-y-3" aria-label="Set a zero-day label">
        <div className="flex flex-wrap gap-3">
          {field("advisoryDisplayId", "Advisory ID", "CVE-2026-12345")}
          {field("proofUrl", "Proof link (https)", "https://", "url")}
          {field("statedBy", "Said by (vendor or CISA)")}
          {field("statedOn", "Said on", "YYYY-MM-DD", "date")}
        </div>
        {problem && (
          <p role="alert" className="text-text-secondary">
            {problem}
          </p>
        )}
        <Button type="submit" loading={set.isPending}>
          Set label
        </Button>
      </Card>
      <ActionNoticeLine notice={notice} />
      <QueryState query={labels} what="the zero-day labels">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No zero-day labels.</EmptyState>
          ) : (
            <PagedRows items={items} field="labelsPage" label="Zero-day labels">
              {(rows) => (
                <Card as="ul" className="divide-y divide-hairline">
                  {rows.map((l) => (
                    <li
                      key={l.advisoryDisplayId}
                      className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/advisories/$id"
                          params={{ id: l.shownOn ?? l.advisoryDisplayId }}
                          className="font-medium font-mono text-accent"
                        >
                          {l.advisoryDisplayId}
                        </Link>{" "}
                        <ExternalLink href={l.proofUrl}>
                          Exploited before a fix ({l.statedBy}, {l.statedOn})
                        </ExternalLink>
                        {l.shownOn === null ? (
                          <div className="text-text-secondary">
                            Not shown: no Advisory has this ID now.
                          </div>
                        ) : (
                          l.shownOn !== l.advisoryDisplayId && (
                            <div className="text-text-secondary">Shown on {l.shownOn}.</div>
                          )
                        )}
                      </div>
                      <Button
                        disabled={remove.isPending}
                        aria-label={`Remove the zero-day label of ${l.advisoryDisplayId}`}
                        onClick={() =>
                          window.confirm(`Remove the zero-day label of ${l.advisoryDisplayId}?`) &&
                          remove.mutate(l.advisoryDisplayId)
                        }
                      >
                        Remove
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
