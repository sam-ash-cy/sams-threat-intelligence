import { FIXED_PAGE_TITLES, THREAT_PROFILE_KINDS, type ThreatProfileKind } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { useThreatProfileList } from "../api/api-queries.ts";
import { Badge } from "../ui/badge.tsx";
import { countOf, countText } from "../ui/count-text.ts";
import { DataTable } from "../ui/data-table.tsx";
import { hasEveryWord } from "../ui/filter-by-name.ts";
import { HeroArt } from "../ui/icons.tsx";
import { ListSearchBox } from "../ui/list-search-box.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { PagedRows } from "../ui/pagination.tsx";
import { SourceNotices, useSourceNames } from "../ui/source-notices.tsx";
import { THREAT_KIND_LABELS, ThreatProfileLink } from "../ui/threat-profile-link.tsx";
import { UrlChoice } from "../ui/url-choice.tsx";

const route = getRouteApi("/threat-profiles");

const KIND_PLURALS: Record<ThreatProfileKind, string> = {
  actor: "Actors",
  malware: "Malware",
  tool: "Tools",
  campaign: "Campaigns",
  technique: "Techniques",
};

/** The kinds counted in the hero; Tools are in the table and the filter. */
const COUNTED_KINDS = ["actor", "malware", "technique", "campaign"] as const;

/**
 * `/threat-profiles`: threat actors, malware, tools, campaigns and techniques
 * by name, each as one Source describes it, filtered by kind, Source and
 * by name or alias, with each Source's licence notice.
 */
export function ThreatProfilesPage() {
  usePageTitle(FIXED_PAGE_TITLES["/threat-profiles"]);
  const { kind, source, q = "" } = route.useSearch();
  const list = useThreatProfileList();
  const sourceName = useSourceNames();
  const wanted = q.trim();
  const items = list.data?.items ?? [];
  const sourceIds = [...new Set(items.map((p) => p.sourceId))].sort();
  const stats: HeroStat[] = COUNTED_KINDS.map((k) => ({
    label: KIND_PLURALS[k],
    value: countText(list.data && items.filter((p) => p.kind === k).length),
    link: { to: "/threat-profiles", search: { kind: k } },
  }));

  return (
    <>
      <PageHero
        eyebrow="Threat profiles"
        title="Who is attacking, and how."
        art={<HeroArt glyph="mask" />}
        description={
          <p>
            Threat actors, malware, tools, campaigns and techniques, as each data source describes
            them. Profiles from two sources are never merged by name.
          </p>
        }
        stats={stats}
      >
        <ListSearchBox
          label="Filter profiles by name or alias"
          placeholder="Name or alias, such as Fancy Bear"
          className="w-full max-w-xl"
        />
      </PageHero>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <UrlChoice
          name="Kind"
          field="kind"
          value={kind}
          none="all"
          options={[
            { value: "all", label: "All" },
            ...THREAT_PROFILE_KINDS.map((k) => ({ value: k, label: KIND_PLURALS[k] })),
          ]}
          wide
          replace
        />
        {sourceIds.length > 1 && (
          <UrlChoice
            name="Source"
            field="source"
            value={source !== undefined && sourceIds.includes(source) ? source : undefined}
            none="all"
            options={[
              { value: "all", label: "Both" },
              ...sourceIds.map((id) => ({ value: id, label: sourceName(id) })),
            ]}
            wide
            replace
          />
        )}
      </div>
      <QueryState query={list} what="the threat profiles">
        {({ items }) => {
          const aliasOf = (p: (typeof items)[number]) =>
            hasEveryWord(q, p.name) ? null : p.aliases.find((a) => hasEveryWord(q, a));
          const shown = items.filter(
            (p) =>
              (kind === undefined || p.kind === kind) &&
              (source === undefined || !sourceIds.includes(source) || p.sourceId === source) &&
              aliasOf(p) !== undefined,
          );
          if (shown.length === 0) {
            return (
              <EmptyState>
                {items.length === 0
                  ? "No threat profiles yet. They arrive with the next ATT&CK and MISP Syncs."
                  : wanted
                    ? `No profile has a name or alias like “${wanted}”.`
                    : "No profile of this kind."}
              </EmptyState>
            );
          }
          return (
            <div className="space-y-4">
              <p role="status" className="text-dense text-text-secondary">
                {countOf(shown.length, "profile")}
              </p>
              <PagedRows items={shown} label="Threat profiles">
                {(rows) => (
                  <DataTable
                    caption="Threat profiles, by name"
                    wide="min-w-[40rem]"
                    columns={[
                      {
                        label: "Name",
                        rowHeader: true,
                        cell: (p) => (
                          <>
                            <ThreatProfileLink profile={p} look="name" />
                            {aliasOf(p) && (
                              <span className="block text-text-secondary">
                                also known as {aliasOf(p)}
                              </span>
                            )}
                          </>
                        ),
                      },
                      {
                        label: "Kind",
                        cell: (p) => <Badge variant="tag">{THREAT_KIND_LABELS[p.kind]}</Badge>,
                      },
                      {
                        label: "ID",
                        cell: (p) => (
                          <span className="font-mono text-text-secondary">{p.externalId}</span>
                        ),
                      },
                      {
                        label: "Advisories",
                        className: "text-right tabular-nums",
                        cell: (p) => p.advisoryCount,
                      },
                      {
                        label: "Source",
                        cell: (p) => (
                          <span className="text-text-secondary">{sourceName(p.sourceId)}</span>
                        ),
                      },
                    ]}
                    rows={rows}
                    rowKey={(p) => `${p.sourceId} ${p.externalId}`}
                  />
                )}
              </PagedRows>
              <SourceNotices sourceIds={sourceIds} />
            </div>
          );
        }}
      </QueryState>
    </>
  );
}
