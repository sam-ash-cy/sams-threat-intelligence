import {
  type AdminAssessedRelationRemove,
  type AdminThreatLinkDecisionRequest,
  adminAssessedRelationRequestSchema,
  type ThreatProfileLink,
} from "@sti/core";
import { useMutation, useQuery } from "@tanstack/react-query";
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
import { useRefreshAdminLists } from "../api/use-refresh-admin-lists.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { hasEveryWord } from "../ui/filter-by-name.ts";
import { FormField, FormProblem } from "../ui/form-field.tsx";
import { linkClass } from "../ui/link-class.ts";
import { useListFilters } from "../ui/list-filters.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState } from "../ui/page-states.tsx";
import { AdvisoryLink } from "../ui/record-links.tsx";
import { TextInput } from "../ui/text-input.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";
import { AdminFilteredTable, DECISION_WORDS, RowActions } from "./admin-filtered-table.tsx";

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
      className={linkClass("record")}
    >
      {p.name}
    </Link>
  );
}

export function ThreatLinkQueue({ csrfToken }: { csrfToken: string }) {
  const refresh = useRefreshAdminLists(ADMIN_KEYS.threatLinks);
  const candidates = useQuery({
    queryKey: ADMIN_KEYS.threatLinks,
    queryFn: readThreatLinkCandidates,
  });
  const { linkWhere: where, linkQ: q } = useListFilters(["linkWhere", "linkQ"]);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const decide = useMutation({
    mutationFn: (body: AdminThreatLinkDecisionRequest) => decideThreatLink(csrfToken, body),
    onSuccess: (_, body) =>
      setNotice({
        done: true,
        text: `${DECISION_WORDS[body.decision]}: ${body.profile.externalId}.`,
      }),
    onError: () =>
      setNotice({ done: false, text: "Could not save that decision. The list is reloaded." }),
    onSettled: refresh,
  });
  return (
    <PageSection id="mentions" title="Threat profile mentions">
      <p className="text-text-secondary">
        Advisories and news whose text names a threat profile's ATT&CK ID. Only confirmed links show
        on the profile. There is no undo, so each asks first.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={candidates} what="the threat profile mentions">
        {({ items }) => (
          <AdminFilteredTable
            items={items}
            passes={(c) =>
              (where === "" || c.target.kind === where) &&
              hasEveryWord(q, c.profile.name, c.profile.externalId, c.title)
            }
            things="mentions"
            none="No threat profile mentions to review."
            filterLabel="Filter the threat profile mentions"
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
            pageField="threatLinksPage"
            caption="Threat profile mentions"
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
                      <AdvisoryLink id={c.target.displayId} />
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
                  const where = c.target.kind === "advisory" ? c.target.displayId : "news item";
                  const label = `${c.profile.externalId} in ${where} ${c.title}`;
                  const body = { profile: refOf(c.profile), target: c.target };
                  return (
                    <RowActions
                      about={label}
                      disabled={decide.isPending}
                      actions={[
                        {
                          label: "Confirm",
                          onClick: () =>
                            window.confirm(`Confirm that ${where} is about ${c.profile.name}?`) &&
                            decide.mutate({ ...body, decision: "confirmed" }),
                        },
                        {
                          label: "Reject",
                          onClick: () =>
                            window.confirm(`Reject the link of ${where} to ${c.profile.name}?`) &&
                            decide.mutate({ ...body, decision: "rejected" }),
                        },
                      ]}
                    />
                  );
                },
              },
            ]}
          />
        )}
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
  const relations = useQuery({ queryKey: ADMIN_KEYS.relations, queryFn: readAssessedRelations });
  const { relationType: type, relationQ } = useListFilters(["relationType", "relationQ"]);
  const [form, setForm] = useState<Record<Field, string>>({
    from: "",
    type: "",
    to: "",
    reason: "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const refresh = useRefreshAdminLists(ADMIN_KEYS.relations);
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
            <FormField key={f.id} label={f.label}>
              <TextInput
                required
                placeholder={f.placeholder}
                value={form[f.id]}
                invalid={problem !== null}
                onChange={(e) => setForm({ ...form, [f.id]: e.target.value })}
              />
            </FormField>
          ))}
        </div>
        <FormProblem>{problem}</FormProblem>
        <Button type="submit" loading={save.isPending}>
          Save relation
        </Button>
      </Card>
      <ActionNoticeLine notice={notice} />
      <QueryState query={relations} what="the assessed relations">
        {({ items }) => (
          <AdminFilteredTable
            items={items}
            passes={(r) =>
              (type === "" || r.type === type) &&
              hasEveryWord(relationQ, r.from.name, r.to.name, r.reason)
            }
            things="assessed relations"
            none="No assessed relations yet."
            filterLabel="Filter the assessed relations"
            filters={[
              {
                key: "relationType",
                label: "Relation",
                type: "select",
                options: [...new Set(items.map((r) => r.type))]
                  .sort()
                  .map((t) => ({ value: t, label: t })),
              },
              { key: "relationQ", label: "Profile or reason", type: "text" },
            ]}
            queue
            pageField="relationsPage"
            caption="Assessed relations"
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
                    <RowActions
                      about={label}
                      disabled={remove.isPending}
                      actions={[
                        {
                          label: "Remove",
                          onClick: () => window.confirm(`Remove "${label}"?`) && remove.mutate(key),
                        },
                      ]}
                    />
                  );
                },
              },
            ]}
          />
        )}
      </QueryState>
    </PageSection>
  );
}
