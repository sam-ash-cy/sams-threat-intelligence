import type { ThreatProfileKind, ThreatProfilePageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useSources, useThreatProfile } from "../api/api-queries.ts";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState, SkeletonPage } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { RelativeTime } from "../ui/relative-time.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/threat-profiles/$sourceId/$externalId");

export const THREAT_KIND_LABELS: Record<ThreatProfileKind, string> = {
  actor: "Actor",
  malware: "Malware",
  tool: "Tool",
  campaign: "Campaign",
  technique: "Technique",
};

type Relation = ThreatProfilePageResponse["relations"][number];

/** Related profiles in these groups, in this order. */
const RELATION_GROUPS: { title: string; kinds: ThreatProfileKind[] }[] = [
  { title: "Techniques", kinds: ["technique"] },
  { title: "Software", kinds: ["malware", "tool"] },
  { title: "Actors", kinds: ["actor"] },
  { title: "Campaigns", kinds: ["campaign"] },
];

/**
 * `/threat-profiles/:sourceId/:externalId`: one threat profile as its Source
 * describes it (ADR-0052): aliases, description, related techniques,
 * software, actors and campaigns with who states each (a Source, or the Admin
 * with a reason), the Advisories and Bulletins the Admin confirmed mention it,
 * and each Source's licence notice.
 */
export function ThreatProfilePage() {
  const { sourceId, externalId } = route.useParams();
  const profile = useThreatProfile(sourceId, externalId);
  const t = profile.data;
  usePageTitle(t && `${t.name} (${THREAT_KIND_LABELS[t.kind]})`);
  return (
    <QueryState
      query={profile}
      what="this threat profile"
      loading={<SkeletonPage />}
      notFound={<NotFoundPage what="threat profile" />}
    >
      {(p) => <ThreatProfileDetails profile={p} />}
    </QueryState>
  );
}

function ThreatProfileDetails({ profile: p }: { profile: ThreatProfilePageResponse }) {
  const sourceName = useSourceNames();
  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[{ label: "Threat profiles", link: { to: "/threat-profiles" } }, { label: p.name }]}
      />
      <PageHeader
        title={p.name}
        eyebrow={
          <span className="text-dense text-text-secondary">
            {THREAT_KIND_LABELS[p.kind]} <span className="font-mono">{p.externalId}</span>, from{" "}
            {sourceName(p.sourceId)}
          </span>
        }
      >
        {p.aliases.length > 0 && (
          <p>
            <span className="text-text-secondary">Also known as </span>
            {p.aliases.join(", ")}
          </p>
        )}
        <p className="flex flex-wrap gap-4 text-text-secondary">
          {p.url && <ExternalLink href={p.url}>On {sourceName(p.sourceId)}</ExternalLink>}
          {p.sourceModifiedAt && (
            <span>
              Changed at the Source <RelativeTime iso={p.sourceModifiedAt.toISOString()} />
            </span>
          )}
        </p>
      </PageHeader>
      {p.description && <ThreatDescription text={p.description} />}
      {RELATION_GROUPS.map(({ title, kinds }) => {
        const relations = p.relations.filter((r) => kinds.includes(r.profile.kind));
        return (
          relations.length > 0 && (
            <PageSection key={title} title={`${title} (${relations.length})`}>
              <FoldedList
                noun={title.toLowerCase()}
                items={relations.map((r) => (
                  <li
                    key={`${r.direction} ${r.type} ${r.claim} ${r.sourceId} ${r.profile.sourceId} ${r.profile.externalId}`}
                    className="space-y-0.5 py-2"
                  >
                    <RelationLine relation={r} />
                    <div className="text-dense text-text-secondary">
                      {r.claim === "assessed"
                        ? `Assessed by the Admin: ${r.reason ?? ""}`
                        : `Reported by ${sourceName(r.sourceId)}`}
                    </div>
                  </li>
                ))}
              />
            </PageSection>
          )
        );
      })}
      {p.advisories.length > 0 && (
        <PageSection title={`Advisories that mention it (${p.advisories.length})`}>
          <ul className={LIST}>
            {p.advisories.map((a) => (
              <li key={a.displayId} className="py-2">
                <Link
                  to="/advisories/$id"
                  params={{ id: a.displayId }}
                  className="font-mono text-accent"
                >
                  {a.displayId}
                </Link>{" "}
                {a.title}
              </li>
            ))}
          </ul>
        </PageSection>
      )}
      {p.bulletins.length > 0 && (
        <PageSection title={`News that mentions it (${p.bulletins.length})`}>
          <ul className={LIST}>
            {p.bulletins.map((b) => (
              <li key={b.url} className="space-y-0.5 py-2">
                <ExternalLink href={b.url}>{b.title}</ExternalLink>
                <div className="text-dense text-text-secondary">
                  From {sourceName(b.sourceId)}
                  {b.publishedAt && (
                    <>
                      , <RelativeTime iso={b.publishedAt.toISOString()} />
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </PageSection>
      )}
      <ThreatSourceNotices
        sourceIds={[...new Set([p.sourceId, ...p.relations.map((r) => r.profile.sourceId)])]}
      />
    </div>
  );
}

function RelationLine({ relation: r }: { relation: Relation }) {
  const other = (
    <Link
      to="/threat-profiles/$sourceId/$externalId"
      params={{ sourceId: r.profile.sourceId, externalId: r.profile.externalId }}
      className="font-medium text-accent"
    >
      {r.profile.name}
    </Link>
  );
  return r.direction === "out" ? (
    <div>
      <span className="text-text-secondary">{r.type}</span> {other}
    </div>
  ) : (
    <div>
      {other} <span className="text-text-secondary">{r.type} this</span>
    </div>
  );
}

const HTTPS_MARKDOWN_LINK = /\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g;

/** The stored plain text: paragraphs, with its https Markdown links as links; nothing as HTML. */
function ThreatDescription({ text }: { text: string }) {
  return (
    <div className="max-w-prose space-y-3">
      {text.split(/\n{2,}/).map((paragraph, i) => {
        const parts: ReactNode[] = [];
        let last = 0;
        for (const m of paragraph.matchAll(HTTPS_MARKDOWN_LINK)) {
          parts.push(paragraph.slice(last, m.index));
          parts.push(
            <ExternalLink key={m.index} href={m[2] ?? ""}>
              {m[1]}
            </ExternalLink>,
          );
          last = m.index + m[0].length;
        }
        parts.push(paragraph.slice(last));
        // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs of one fixed text never move.
        return <p key={i}>{parts}</p>;
      })}
    </div>
  );
}

const LIST = "divide-y divide-hairline border-hairline border-y";

/** Lists longer than this show their first rows and a button for the rest. */
const FOLD_AT = 10;

function FoldedList({ items, noun }: { items: ReactNode[]; noun: string }) {
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, FOLD_AT);
  return (
    <>
      <ul className={LIST}>{shown}</ul>
      {items.length > FOLD_AT && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="inline-flex min-h-target items-center text-accent underline-offset-2 hover:underline"
        >
          {open ? `Show the first ${FOLD_AT} only` : `Show all ${items.length} ${noun}`}
        </button>
      )}
    </>
  );
}

/** Each Source's name, from `/api/sources`, or its ID until that loads. */
export function useSourceNames() {
  const sources = useSources();
  return (id: string) => sources.data?.items.find((s) => s.id === id)?.attribution?.name ?? id;
}

/** The credit, licence and terms each Source asks for (ADR-0014, ADR-0043). */
export function ThreatSourceNotices({ sourceIds }: { sourceIds: string[] }) {
  const sources = useSources();
  const shown = (sources.data?.items ?? []).filter(
    (s) => sourceIds.includes(s.id) && s.attribution !== null,
  );
  if (shown.length === 0) return null;
  return (
    <section aria-label="Sources and licences" className="space-y-2 text-dense text-text-secondary">
      {shown.map(({ id, attribution: a }) => (
        <p key={id}>
          From <ExternalLink href={a?.homepage ?? ""}>{a?.name}</ExternalLink>. Licence:{" "}
          {a?.licence == null ? (
            "not recorded, see the terms"
          ) : a.licenceUrl !== null ? (
            <ExternalLink href={a.licenceUrl}>{a.licence}</ExternalLink>
          ) : (
            a.licence
          )}
          . <ExternalLink href={a?.termsUrl ?? ""}>Terms of use</ExternalLink>.
          {a?.notice && <> {a.notice}</>}
        </p>
      ))}
    </section>
  );
}
