import {
  ADMIN_QUEUE_MAX,
  type AdminAssessedRelationRemove,
  type AdminThreatLinkDecisionRequest,
  adminAssessedRelationRequestSchema,
  type ThreatProfileLink,
} from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  decideThreatLink,
  readAssessedRelations,
  readThreatLinkCandidates,
  removeAssessedRelation,
  saveAssessedRelation,
} from "../api/admin-threat-requests.ts";
import { isNotFound } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { DataTable } from "../ui/data-table.tsx";
import { ListFilters, matchesText, useListFilters } from "../ui/list-filters.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { PagedRows } from "../ui/pagination.tsx";
import { TextInput } from "../ui/text-input.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";

const RELATIONS_KEY = ADMIN_KEYS.relations;
const LINKS_KEY = ADMIN_KEYS.threatLinks;
const AUDIT_KEY = ADMIN_KEYS.audit;

/**
 * The Admin's threat profile work: the review queue of Advisories
 * and Bulletins that mention a profile's ATT&CK ID, and the Admin's own
 * `assessed` relations, each with a reason. Every write sends the CSRF token.
 */

const refOf = (p: ThreatProfileLink) => ({ sourceId: p.sourceId, externalId: p.externalId });

function ProfileLink({ profile: p }: { profile: ThreatProfileLink }) {
  return (
    <Link
      to="/threat-profiles/$sourceId/$externalId"
      params={refOf(p)}
      className="font-medium text-accent"
    >
      {p.name}
    </Link>
  );
}

export function ThreatLinkQueue({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const candidates = useQuery({ queryKey: LINKS_KEY, queryFn: readThreatLinkCandidates });
  const { linkWhere: where, linkQ: q } = useListFilters(["linkWhere", "linkQ"]);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const decide = useMutation({
    mutationFn: (body: AdminThreatLinkDecisionRequest) => decideThreatLink(csrfToken, body),
    onSuccess: (_, body) =>
      setNotice({
        done: true,
        text: `${body.decision === "confirmed" ? "Confirmed" : "Rejected"}: ${body.profile.externalId}.`,
      }),
    onError: () =>
      setNotice({ done: false, text: "Could not save that decision. The list is reloaded." }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: LINKS_KEY });
      void client.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });
  return (
    <PageSection id="mentions" title="Threat profile mentions">
      <p className="text-text-secondary">
        Advisories and news whose text names a threat profile's ATT&CK ID. Only confirmed links show
        on the profile. There is no undo, so each asks first.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={candidates} what="the threat profile mentions">
        {({ items }) => {
          if (items.length === 0)
            return <EmptyState>No threat profile mentions to review.</EmptyState>;
          const shown = items.filter(
            (c) =>
              (where === "" || c.target.kind === where) &&
              matchesText(q, c.profile.name, c.profile.externalId, c.title),
          );
          return (
            <>
              <ListFilters
                label="Filter the threat profile mentions"
                filters={[
                  {
                    key: "linkWhere",
                    label: "Mentioned in",
                    type: "select",
                    options: [
                      { value: "advisory", label: "Advisories" },
                      { value: "bulletin", label: "News items" },
                    ],
                  },
                  { key: "linkQ", label: "Profile or title", type: "text" },
                ]}
              />
              {shown.length === 0 ? (
                <EmptyState>No mentions pass these filters.</EmptyState>
              ) : (
                <PagedRows items={shown} field="threatLinksPage" label="Threat profile links">
                  {(rows) => (
                    <DataTable
                      caption="Threat profile mentions"
                      rows={rows}
                      rowKey={(c) => `${c.profile.externalId} ${JSON.stringify(c.target)}`}
                      columns={[
                        {
                          label: "Profile",
                          cell: (c) => (
                            <div>
                              <ProfileLink profile={c.profile} />{" "}
                              <span className="font-mono text-dense text-text-secondary">
                                {c.profile.externalId}
                              </span>
                            </div>
                          ),
                        },
                        {
                          label: "Mentioned in",
                          className: "text-text-secondary",
                          cell: (c) => (
                            <>
                              {c.target.kind === "advisory" ? (
                                <Link
                                  to="/advisories/$id"
                                  params={{ id: c.target.displayId }}
                                  className="font-mono text-accent"
                                >
                                  {c.target.displayId}
                                </Link>
                              ) : (
                                "News item"
                              )}
                              : {c.title}
                            </>
                          ),
                        },
                        {
                          label: "Decide",
                          hideLabel: true,
                          cell: (c) => {
                            const where =
                              c.target.kind === "advisory" ? c.target.displayId : "news item";
                            const label = `${c.profile.externalId} in ${where} ${c.title}`;
                            const body = { profile: refOf(c.profile), target: c.target };
                            return (
                              <div className="flex flex-wrap justify-end gap-2">
                                <Button
                                  disabled={decide.isPending}
                                  aria-label={`Confirm ${label}`}
                                  onClick={() =>
                                    window.confirm(
                                      `Confirm that ${where} is about ${c.profile.name}?`,
                                    ) && decide.mutate({ ...body, decision: "confirmed" })
                                  }
                                >
                                  Confirm
                                </Button>
                                <Button
                                  disabled={decide.isPending}
                                  aria-label={`Reject ${label}`}
                                  onClick={() =>
                                    window.confirm(
                                      `Reject the link of ${where} to ${c.profile.name}?`,
                                    ) && decide.mutate({ ...body, decision: "rejected" })
                                  }
                                >
                                  Reject
                                </Button>
                              </div>
                            );
                          },
                        },
                      ]}
                    />
                  )}
                </PagedRows>
              )}
            </>
          );
        }}
      </QueryState>
    </PageSection>
  );
}

/** `mitre-attack/G0007`, as in the profile's address; the ID never holds a slash. */
function parseRef(text: string) {
  const at = text.trim().lastIndexOf("/");
  return { sourceId: text.trim().slice(0, at), externalId: text.trim().slice(at + 1) };
}

const FIELDS = [
  { id: "from", label: "From profile", placeholder: "misp-galaxy/5e0a…" },
  { id: "type", label: "Relation", placeholder: "same-as" },
  { id: "to", label: "To profile", placeholder: "mitre-attack/G0007" },
  { id: "reason", label: "Reason", placeholder: "Why we state it" },
] as const;
type Field = (typeof FIELDS)[number]["id"];

export function AssessedRelations({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const relations = useQuery({ queryKey: RELATIONS_KEY, queryFn: readAssessedRelations });
  const { relationType: type, relationQ } = useListFilters(["relationType", "relationQ"]);
  const [form, setForm] = useState<Record<Field, string>>({
    from: "",
    type: "",
    to: "",
    reason: "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: RELATIONS_KEY });
    void client.invalidateQueries({ queryKey: AUDIT_KEY });
  };
  const save = useMutation({
    mutationFn: (body: Parameters<typeof saveAssessedRelation>[1]) =>
      saveAssessedRelation(csrfToken, body),
    onSuccess: (_, body) => {
      setForm({ from: "", type: "", to: "", reason: "" });
      setProblem(null);
      const { reason: _r, ...key } = body;
      // Saving an existing relation only changes its reason; Undo (a remove) would delete it.
      const same = (a: ThreatProfileLink, b: typeof body.from) =>
        a.sourceId === b.sourceId && a.externalId === b.externalId;
      const replaced = relations.data?.items.some(
        (r) => r.type === body.type && same(r.from, body.from) && same(r.to, body.to),
      );
      setNotice({
        done: true,
        text: `Saved: ${body.from.externalId} ${body.type} ${body.to.externalId}.`,
        undo: replaced ? undefined : () => remove.mutate(key),
      });
    },
    onError: (error) =>
      setProblem(
        isNotFound(error) ? "One of those profiles does not exist." : "Could not save it.",
      ),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (body: AdminAssessedRelationRemove) => removeAssessedRelation(csrfToken, body),
    onSuccess: () => setNotice({ done: true, text: "Relation removed." }),
    onError: () => setNotice({ done: false, text: "Could not remove it. The list is reloaded." }),
    onSettled: refresh,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = adminAssessedRelationRequestSchema.safeParse({
      from: parseRef(form.from),
      to: parseRef(form.to),
      type: form.type.trim(),
      reason: form.reason,
    });
    if (!body.success) {
      setProblem(
        "Give both profiles as source/ID, a relation in lower-case words with hyphens, and a reason.",
      );
      return;
    }
    save.mutate(body.data);
  };

  return (
    <PageSection id="relations" title="Assessed threat relations">
      <p className="text-text-secondary">
        Our own statements, shown on both profiles as assessed, with the reason.
      </p>
      <Card as="form" onSubmit={submit} className="space-y-3" aria-label="Add an assessed relation">
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <div key={f.id} className="space-y-1">
              <label htmlFor={`assessed-${f.id}`} className="block font-medium">
                {f.label}
              </label>
              <TextInput
                id={`assessed-${f.id}`}
                required
                placeholder={f.placeholder}
                value={form[f.id]}
                invalid={problem !== null}
                onChange={(e) => setForm({ ...form, [f.id]: e.target.value })}
              />
            </div>
          ))}
        </div>
        {problem && (
          <p role="alert" className="text-text-secondary">
            {problem}
          </p>
        )}
        <Button type="submit" loading={save.isPending}>
          Save relation
        </Button>
      </Card>
      <ActionNoticeLine notice={notice} />
      <QueryState query={relations} what="the assessed relations">
        {({ items }) => {
          if (items.length === 0) return <EmptyState>No assessed relations yet.</EmptyState>;
          const types = [...new Set(items.map((r) => r.type))].sort();
          const shown = items.filter(
            (r) =>
              (type === "" || r.type === type) &&
              matchesText(relationQ, r.from.name, r.to.name, r.reason),
          );
          return (
            <>
              <ListFilters
                label="Filter the assessed relations"
                filters={[
                  {
                    key: "relationType",
                    label: "Relation",
                    type: "select",
                    options: types.map((t) => ({ value: t, label: t })),
                  },
                  { key: "relationQ", label: "Profile or reason", type: "text" },
                ]}
              />
              {items.length >= ADMIN_QUEUE_MAX && (
                <p className="text-text-secondary">
                  Only the first {ADMIN_QUEUE_MAX.toLocaleString("en")} assessed relations are
                  loaded, so the filter and pages cover those only.
                </p>
              )}
              {shown.length === 0 ? (
                <EmptyState>No assessed relations pass these filters.</EmptyState>
              ) : (
                <PagedRows items={shown} field="relationsPage" label="Assessed relations">
                  {(rows) => (
                    <DataTable
                      caption="Assessed relations"
                      rows={rows}
                      rowKey={(r) =>
                        `${r.from.sourceId}/${r.from.externalId} ${r.type} ${r.to.sourceId}/${r.to.externalId}`
                      }
                      columns={[
                        { label: "From", cell: (r) => <ProfileLink profile={r.from} /> },
                        {
                          label: "Relation",
                          className: "text-text-secondary",
                          cell: (r) => r.type,
                        },
                        { label: "To", cell: (r) => <ProfileLink profile={r.to} /> },
                        {
                          label: "Reason",
                          className: "hidden text-text-secondary md:table-cell",
                          cell: (r) => r.reason,
                        },
                        {
                          label: "Remove",
                          hideLabel: true,
                          className: "text-right",
                          cell: (r) => {
                            const key = { from: refOf(r.from), to: refOf(r.to), type: r.type };
                            const label = `${r.from.name} ${r.type} ${r.to.name}`;
                            return (
                              <Button
                                disabled={remove.isPending}
                                aria-label={`Remove ${label}`}
                                onClick={() =>
                                  window.confirm(`Remove "${label}"?`) && remove.mutate(key)
                                }
                              >
                                Remove
                              </Button>
                            );
                          },
                        },
                      ]}
                    />
                  )}
                </PagedRows>
              )}
            </>
          );
        }}
      </QueryState>
    </PageSection>
  );
}
