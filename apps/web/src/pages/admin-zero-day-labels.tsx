import { adminZeroDayLabelRequestSchema } from "@sti/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  readZeroDayLabels,
  removeZeroDayLabel,
  setZeroDayLabel,
} from "../api/admin-review-requests.ts";
import { isNotFound } from "../api/read-api.ts";
import { useRefreshAdminLists } from "../api/use-refresh-admin-lists.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { hasEveryWord } from "../ui/filter-by-name.ts";
import { FormField, FormProblem } from "../ui/form-field.tsx";
import { useListFilters } from "../ui/list-filters.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState } from "../ui/page-states.tsx";
import { AdvisoryLink } from "../ui/record-links.tsx";
import { TextInput } from "../ui/text-input.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";
import { AdminFilteredTable, RowActions } from "./admin-filtered-table.tsx";

const EMPTY = { advisoryDisplayId: "", proofUrl: "", statedBy: "", statedOn: "" };

/**
 * Zero-day labels: the Admin sets "Exploited before a fix" on an
 * Advisory, only with an https link to the vendor's or CISA's statement, who
 * made it and when. Shown on the Advisory page with that link.
 */
export function ZeroDayLabels({ csrfToken }: { csrfToken: string }) {
  const { labelQ: q } = useListFilters(["labelQ"]);
  const labels = useQuery({ queryKey: ADMIN_KEYS.zeroDays, queryFn: readZeroDayLabels });
  const [form, setForm] = useState(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const refresh = useRefreshAdminLists(ADMIN_KEYS.zeroDays);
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
        isNotFound(error) ? "No Advisory has that display ID." : "Could not save that label.",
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
    <FormField label={label} className="min-w-0 flex-1 basis-48">
      <TextInput
        required
        type={type}
        {...(placeholder ? { placeholder } : {})}
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
      />
    </FormField>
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
        <FormProblem>{problem}</FormProblem>
        <Button type="submit" loading={set.isPending}>
          Set label
        </Button>
      </Card>
      <ActionNoticeLine notice={notice} />
      <QueryState query={labels} what="the zero-day labels">
        {({ items }) => (
          <AdminFilteredTable
            items={items}
            passes={(l) => hasEveryWord(q, l.advisoryDisplayId, l.statedBy, l.shownOn)}
            things="zero-day labels"
            none="No zero-day labels."
            filterLabel="Filter the zero-day labels"
            filters={[{ key: "labelQ", label: "Advisory or who said so", type: "text" }]}
            queue
            pageField="labelsPage"
            caption="Zero-day labels"
            rowKey={(l) => l.advisoryDisplayId}
            columns={[
              {
                label: "Advisory",
                cell: (l) => (
                  <div>
                    <AdvisoryLink
                      id={l.shownOn ?? l.advisoryDisplayId}
                      shownAs={l.advisoryDisplayId}
                    />
                    {l.shownOn === null ? (
                      <div className="text-dense text-text-secondary">
                        Not shown: no Advisory has this ID now.
                      </div>
                    ) : (
                      l.shownOn !== l.advisoryDisplayId && (
                        <div className="text-dense text-text-secondary">Shown on {l.shownOn}.</div>
                      )
                    )}
                  </div>
                ),
              },
              {
                label: "Proof",
                cell: (l) => (
                  <ExternalLink href={l.proofUrl}>
                    Exploited before a fix ({l.statedBy}, {l.statedOn})
                  </ExternalLink>
                ),
              },
              {
                label: "Remove",
                hideLabel: true,
                className: "text-right",
                cell: (l) => (
                  <RowActions
                    about={`the zero-day label of ${l.advisoryDisplayId}`}
                    disabled={remove.isPending}
                    actions={[
                      {
                        label: "Remove",
                        onClick: () =>
                          window.confirm(`Remove the zero-day label of ${l.advisoryDisplayId}?`) &&
                          remove.mutate(l.advisoryDisplayId),
                      },
                    ]}
                  />
                ),
              },
            ]}
          />
        )}
      </QueryState>
    </PageSection>
  );
}
