import {
  type AdminSuggestionList,
  MAX_BULK_REJECT_SUGGESTIONS,
  type SuggestionKind,
} from "@sti/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  decideSuggestion,
  readWaitingSuggestions,
  rejectSuggestions,
} from "../api/admin-review-requests.ts";
import { useRefreshAdminLists } from "../api/use-refresh-admin-lists.ts";
import { Button } from "../ui/button.tsx";
import { Checkbox } from "../ui/choice-group.tsx";
import { countOf } from "../ui/count-text.ts";
import { hasEveryWord } from "../ui/filter-by-name.ts";
import { useListFilters } from "../ui/list-filters.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState } from "../ui/page-states.tsx";
import { PAGE_SIZE, pageOf, usePageNumber } from "../ui/pagination.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";
import { AdminFilteredTable, RowActions } from "./admin-filtered-table.tsx";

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

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** An accepted Suggestion's draft, handed to the Catalogue tab; `n` remounts its editor. */
    catalogDraft?: { n: number; draft: CatalogDraft };
  }
}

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
 * Visitors' Suggestions. Accept records the decision and
 * opens the Catalog editor on the Product, so the change is saved through the
 * `catalog:load` checks; Reject only records it, one at a time or the selected
 * ones at once. Visitor text is shown as plain text, never as HTML or a link.
 */
export function SuggestionQueue({
  csrfToken,
  onAccepted,
}: {
  csrfToken: string;
  onAccepted: (draft: CatalogDraft) => void;
}) {
  const suggestions = useQuery({
    queryKey: ADMIN_KEYS.suggestions,
    queryFn: readWaitingSuggestions,
  });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const refresh = useRefreshAdminLists(ADMIN_KEYS.suggestions);
  const rejectMany = useMutation({
    mutationFn: (ids: number[]) => rejectSuggestions(csrfToken, ids),
    onSuccess: (rejected) => {
      setSelected(new Set());
      setNotice({
        done: true,
        text: `Rejected ${countOf(rejected, "Suggestion")}.`,
      });
    },
    onError: () =>
      setNotice({ done: false, text: "Could not reject those Suggestions. The list is reloaded." }),
    onSettled: refresh,
  });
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
        text: `Accepted. ${s.productName} is open in the catalog editor: check it, then Save.`,
      });
      onAccepted(draftFor(s));
    },
    onError: () =>
      setNotice({
        done: false,
        text: "Could not save that decision. It may already be decided; the list is reloaded.",
      }),
    onSettled: refresh,
  });
  const page = usePageNumber("suggestionsPage");
  const { suggestionKind: kind, suggestionQ: q } = useListFilters([
    "suggestionKind",
    "suggestionQ",
  ]);
  const toggle = (id: number) =>
    setSelected((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <PageSection id="suggestions" title="Suggestions from visitors">
      <p className="text-text-secondary">
        Accept opens the product in the catalog editor, so it is added through the usual checks.
        Reject only records it.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={suggestions} what="the Suggestions">
        {({ items }) => (
          <AdminFilteredTable
            items={items}
            passes={(s) =>
              (kind === "" || s.kind === kind) && hasEveryWord(q, s.productName, s.details)
            }
            things="Suggestions"
            none="No Suggestions waiting."
            filterLabel="Filter the Suggestions"
            filters={[
              {
                key: "suggestionKind",
                label: "Kind",
                type: "select",
                options: Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })),
              },
              { key: "suggestionQ", label: "Product or details", type: "text" },
            ]}
            pageField="suggestionsPage"
            above={(shown) => {
              // Only ids still waiting and shown count: a reload or a filter never rejects one unseen.
              const chosen = shown
                .filter((s) => selected.has(s.id))
                .slice(0, MAX_BULK_REJECT_SUGGESTIONS)
                .map((s) => s.id);
              // Select all takes only the rows on screen, so no unseen Suggestion is rejected.
              const last = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
              const all = pageOf(shown, Math.min(page, last)).slice(0, MAX_BULK_REJECT_SUGGESTIONS);
              const allChosen = all.every((s) => selected.has(s.id));
              return (
                <div className="flex flex-wrap items-center gap-3">
                  <Checkbox
                    checked={allChosen}
                    onChange={() =>
                      setSelected((now) => {
                        const next = new Set(now);
                        for (const s of all) allChosen ? next.delete(s.id) : next.add(s.id);
                        return next;
                      })
                    }
                  >
                    Select all on this page
                  </Checkbox>
                  <Button
                    disabled={chosen.length === 0 || decide.isPending}
                    loading={rejectMany.isPending}
                    onClick={() =>
                      window.confirm(
                        `Reject ${countOf(chosen.length, "Suggestion")}? It cannot be undone.`,
                      ) && rejectMany.mutate(chosen)
                    }
                  >
                    Reject selected ({chosen.length})
                  </Button>
                </div>
              );
            }}
            caption="Suggestions from visitors"
            rowKey={(s) => String(s.id)}
            columns={[
              {
                label: "Select",
                hideLabel: true,
                className: "w-8",
                cell: (s) => (
                  <Checkbox checked={selected.has(s.id)} onChange={() => toggle(s.id)}>
                    <span className="sr-only">Select the Suggestion for {s.productName}</span>
                  </Checkbox>
                ),
              },
              {
                label: "Kind",
                className: "font-medium",
                cell: (s) => KIND_LABELS[s.kind],
              },
              {
                label: "Product",
                cell: (s) => (
                  <div className="space-y-1">
                    <div>
                      {s.productName}
                      {s.productSlug !== null && (
                        <span className="font-mono text-text-secondary"> ({s.productSlug})</span>
                      )}
                    </div>
                    {s.details !== "" && (
                      <p className="whitespace-pre-wrap break-words text-dense text-text-secondary">
                        {s.details}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                label: "Suggested",
                className: "hidden whitespace-nowrap text-dense text-text-secondary md:table-cell",
                cell: (s) => <RelativeTime iso={s.suggestedAt.toISOString()} />,
              },
              {
                label: "Decide",
                hideLabel: true,
                cell: (s) => (
                  <RowActions
                    about={`the Suggestion for ${s.productName}`}
                    disabled={decide.isPending || rejectMany.isPending}
                    actions={[
                      {
                        label: "Accept and edit",
                        loading: decide.isPending && decide.variables.s.id === s.id,
                        onClick: () => decide.mutate({ s, decision: "accepted" }),
                      },
                      {
                        label: "Reject",
                        onClick: () =>
                          window.confirm(
                            `Reject the Suggestion for ${s.productName}? It cannot be undone.`,
                          ) && decide.mutate({ s, decision: "rejected" }),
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
