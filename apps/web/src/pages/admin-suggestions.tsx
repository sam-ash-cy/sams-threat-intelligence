import type { AdminSuggestionList, SuggestionKind } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import { decideSuggestion, readWaitingSuggestions } from "../api/admin-review-requests.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";

const SUGGESTIONS_KEY = ADMIN_KEYS.suggestions;
const AUDIT_KEY = ADMIN_KEYS.audit;

const KIND_LABELS: Record<SuggestionKind, string> = {
  product: "New Product",
  identifier: "Identifier",
  feed: "Feed",
  correction: "Correction",
};

/**
 * What the Catalog editor opens with: a tracked Product's slug, or a new
 * entry's YAML, plus the Suggestion itself as plain text to work from.
 */
export type CatalogDraft = ({ slug: string } | { yaml: string }) & { note: string };

type Suggestion = AdminSuggestionList["items"][number];

/** A new Product's starting YAML; the name is JSON-quoted, which YAML reads as-is. */
export function draftFor(s: Suggestion): CatalogDraft {
  const note = `${KIND_LABELS[s.kind]}: ${s.productName}${s.details === "" ? "" : `\n${s.details}`}`;
  if (s.productSlug !== null) return { slug: s.productSlug, note };
  return {
    note,
    yaml: `products:\n  - name: ${JSON.stringify(s.productName)}\n    categories: []\n    identifiers: []\n`,
  };
}

/**
 * Visitors' Suggestions (ADR-0015, ADR-0067). Accept records the decision and
 * opens the Catalog editor on the Product, so the change is saved through the
 * `catalog:load` checks; Reject only records it. Visitor text is shown as
 * plain text, never as HTML or a link.
 */
export function SuggestionQueue({
  csrfToken,
  onAccepted,
  mayReplaceEditor,
}: {
  csrfToken: string;
  onAccepted: (draft: CatalogDraft) => void;
  /** False when the Admin keeps unsaved Catalog editor text instead. */
  mayReplaceEditor: () => boolean;
}) {
  const client = useQueryClient();
  const suggestions = useQuery({ queryKey: SUGGESTIONS_KEY, queryFn: readWaitingSuggestions });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const decide = useMutation({
    mutationFn: ({ s, decision }: { s: Suggestion; decision: "accepted" | "rejected" }) =>
      decideSuggestion(csrfToken, { id: s.id, decision }),
    onSuccess: (_, { s, decision }) => {
      if (decision === "rejected") {
        setNotice({ done: true, text: `Rejected the Suggestion for ${s.productName}.` });
        return;
      }
      setNotice({
        done: true,
        text: `Accepted. ${s.productName} is open in the catalog editor below: check it, then Save.`,
      });
      onAccepted(draftFor(s));
    },
    onError: () =>
      setNotice({
        done: false,
        text: "Could not save that decision. It may already be decided; the list is reloaded.",
      }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: SUGGESTIONS_KEY });
      void client.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });

  return (
    <PageSection id="suggestions" title="Suggestions from visitors">
      <p className="text-text-secondary">
        Accept opens the product in the catalog editor, so it is added through the usual checks.
        Reject only records it.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={suggestions} what="the Suggestions">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No Suggestions waiting.</EmptyState>
          ) : (
            <Card as="ul" className="divide-y divide-hairline">
              {items.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div>
                      <span className="font-medium">{KIND_LABELS[s.kind]}:</span> {s.productName}
                      {s.productSlug !== null && (
                        <span className="font-mono text-text-secondary"> ({s.productSlug})</span>
                      )}
                    </div>
                    {s.details !== "" && (
                      <p className="whitespace-pre-wrap break-words text-text-secondary">
                        {s.details}
                      </p>
                    )}
                    <div className="text-dense text-text-secondary">
                      Suggested <RelativeTime iso={s.suggestedAt.toISOString()} />
                    </div>
                  </div>
                  <Button
                    aria-label={`Accept and edit the Suggestion for ${s.productName}`}
                    loading={decide.isPending && decide.variables?.s.id === s.id}
                    onClick={() => mayReplaceEditor() && decide.mutate({ s, decision: "accepted" })}
                  >
                    Accept and edit
                  </Button>
                  <Button
                    disabled={decide.isPending}
                    aria-label={`Reject the Suggestion for ${s.productName}`}
                    onClick={() =>
                      window.confirm(
                        `Reject the Suggestion for ${s.productName}? It cannot be undone.`,
                      ) && decide.mutate({ s, decision: "rejected" })
                    }
                  >
                    Reject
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
