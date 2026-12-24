import { adminZeroDayLabelRequestSchema } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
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
import { TextInput } from "../ui/text-input.tsx";

const LABELS_KEY = ["admin", "review", "zero-days"];
const AUDIT_KEY = ["admin", "audit"];
const EMPTY = { advisoryDisplayId: "", proofUrl: "", statedBy: "", statedOn: "" };

/**
 * Zero-day labels (ADR-0047): the Admin sets "Exploited before a fix" on an
 * Advisory, only with an https link to the vendor's or CISA's statement, who
 * made it and when. Shown on the Advisory page with that link.
 */
export function ZeroDayLabels({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const labels = useQuery({ queryKey: LABELS_KEY, queryFn: readZeroDayLabels });
  const [form, setForm] = useState(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: LABELS_KEY });
    void client.invalidateQueries({ queryKey: AUDIT_KEY });
  };
  const set = useMutation({
    mutationFn: (body: typeof EMPTY) => setZeroDayLabel(csrfToken, body),
    onSuccess: () => setForm(EMPTY),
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
  const field = (name: keyof typeof EMPTY, label: string, placeholder?: string) => (
    <label className="min-w-0 flex-1 space-y-1">
      <span className="block font-medium">{label}</span>
      <TextInput
        required
        {...(placeholder ? { placeholder } : {})}
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
      />
    </label>
  );

  return (
    <PageSection title="Review queue: zero-day labels">
      <Card as="form" onSubmit={submit} className="space-y-3" aria-label="Set a zero-day label">
        <div className="flex flex-wrap gap-3">
          {field("advisoryDisplayId", "Advisory display ID")}
          {field("proofUrl", "Proof link (https)", "https://")}
          {field("statedBy", "Stated by (vendor or CISA)")}
          {field("statedOn", "Stated on", "YYYY-MM-DD")}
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
      {remove.isError && (
        <p role="alert" className="text-text-secondary">
          Could not remove that label. It may already be removed; the list is reloaded.
        </p>
      )}
      <QueryState query={labels} what="the zero-day labels">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No zero-day labels.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((l) => (
                <li
                  key={l.advisoryDisplayId}
                  className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium font-mono">{l.advisoryDisplayId}</span>{" "}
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
                    onClick={() => remove.mutate(l.advisoryDisplayId)}
                  >
                    Remove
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
