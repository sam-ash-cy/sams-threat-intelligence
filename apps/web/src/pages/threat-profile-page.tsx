import type { ThreatProfileKind, ThreatProfilePageResponse } from "@sti/core";
import { threatProfilePageTitle } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useThreatProfile } from "../api/api-queries.ts";
import { Badge } from "../ui/badge.tsx";
import { Card, cardClass } from "../ui/card.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { HeroExternalLink } from "../ui/hero-actions.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState, SkeletonPage } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { PagedRows } from "../ui/pagination.tsx";
import { AdvisoryLink } from "../ui/record-links.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { ShowMoreList, ShowMoreText } from "../ui/show-more.tsx";
import { SourceNotices, useSourceNames } from "../ui/source-notices.tsx";
import { THREAT_KIND_LABELS, ThreatProfileLink } from "../ui/threat-profile-link.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/threat-profiles/$sourceId/$externalId");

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
 * describes it: aliases, description, related techniques,
 * software, actors and campaigns with who states each (a Source, or the Admin
 * with a reason), the Advisories and Bulletins the Admin confirmed mention it,
 * and each Source's licence notice.
 */
export function ThreatProfilePage() {
  const { sourceId, externalId } = route.useParams();
  const profile = useThreatProfile(sourceId, externalId);
  const t = profile.data;
  usePageTitle(t && threatProfilePageTitle(t.name, t.kind));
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
  const ofKinds = (kinds: ThreatProfileKind[]) =>
    p.relations.filter((r) => kinds.includes(r.profile.kind)).length;
  const stats: HeroStat[] = [
    { label: "Advisories", value: p.advisories.length },
    { label: "Actors", value: ofKinds(["actor"]) },
    { label: "Techniques", value: ofKinds(["technique"]) },
    { label: "Software", value: ofKinds(["malware", "tool"]) },
  ];
  return (
    <>
      <PageHero
        crumbs={[{ label: "Threat profiles", link: { to: "/threat-profiles" } }, { label: p.name }]}
        eyebrow={
          <>
            {THREAT_KIND_LABELS[p.kind]} <span className="font-mono">{p.externalId}</span>, from{" "}
            {sourceName(p.sourceId)}
          </>
        }
        title={p.name}
        art={<HeroArt glyph="mask" />}
        actions={<HeroExternalLink href={p.url}>Open on {sourceName(p.sourceId)}</HeroExternalLink>}
        stats={stats}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          {p.description && (
            <Card as="section" aria-label="Description">
              <ShowMoreText lines={10}>
                <ThreatDescription text={p.description} />
              </ShowMoreText>
            </Card>
          )}
          {RELATION_GROUPS.map(({ title, kinds }) => {
            const relations = p.relations.filter((r) => kinds.includes(r.profile.kind));
            return (
              relations.length > 0 && (
                <PageSection key={title} title={`${title} (${relations.length})`}>
                  <ShowMoreList items={relations} shown={10} noun={title.toLowerCase()}>
                    {(shown) => (
                      <ul className="grid gap-2 sm:grid-cols-2">
                        {shown.map((r) => (
                          <li
                            key={`${r.direction} ${r.type} ${r.claim} ${r.sourceId} ${r.profile.sourceId} ${r.profile.externalId}`}
                            className={`${cardClass("compact")} space-y-1`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <RelationLine relation={r} />
                              <span className="shrink-0 text-dense">
                                <Badge variant="tag">{THREAT_KIND_LABELS[r.profile.kind]}</Badge>
                              </span>
                            </div>
                            <div className="text-dense text-text-secondary">
                              {r.claim === "assessed"
                                ? `Our assessment: ${r.reason ?? ""}`
                                : `Reported by ${sourceName(r.sourceId)}`}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </ShowMoreList>
                </PageSection>
              )
            );
          })}
          {p.advisories.length > 0 && (
            <PageSection title={`Advisories that mention it (${p.advisories.length})`}>
              <PagedRows
                items={p.advisories}
                field="advisoriesPage"
                label="Advisories that mention it"
              >
                {(rows) => (
                  <Card as="ul" variant="compact" className="divide-y divide-hairline py-0">
                    {rows.map((a) => (
                      <li key={a.displayId} className="py-2">
                        <AdvisoryLink id={a.displayId} /> {a.title}
                      </li>
                    ))}
                  </Card>
                )}
              </PagedRows>
            </PageSection>
          )}
          {p.bulletins.length > 0 && (
            <PageSection title={`News that mentions it (${p.bulletins.length})`}>
              <PagedRows items={p.bulletins} field="newsPage" label="News that mentions it">
                {(rows) => (
                  <Card as="ul" variant="compact" className="divide-y divide-hairline py-0">
                    {rows.map((b) => (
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
                  </Card>
                )}
              </PagedRows>
            </PageSection>
          )}
        </div>
        <Card as="aside" aria-label="About this profile" className="space-y-4 self-start">
          {p.aliases.length > 0 && (
            <AsideFact title="Also known as">{p.aliases.join(", ")}</AsideFact>
          )}
          {p.sourceModifiedAt && (
            <AsideFact title="Changed at the Source">
              <RelativeTime iso={p.sourceModifiedAt.toISOString()} />
            </AsideFact>
          )}
          <div className="space-y-1">
            <h2 className="font-semibold">Sources and licences</h2>
            <SourceNotices
              sourceIds={[...new Set([p.sourceId, ...p.relations.map((r) => r.profile.sourceId)])]}
            />
          </div>
        </Card>
      </div>
    </>
  );
}

function AsideFact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="font-semibold">{title}</h2>
      <p className="text-text-secondary">{children}</p>
    </div>
  );
}

function RelationLine({ relation: r }: { relation: Relation }) {
  const other = <ThreatProfileLink profile={r.profile} />;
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
