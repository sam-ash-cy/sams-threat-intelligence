import { FIXED_PAGE_TITLES, THREAT_PROFILE_KINDS, type ThreatProfileKind } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useThreatProfileList } from "../api/api-queries.ts";
import { SegmentedControl } from "../ui/filter-panel.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SearchInput } from "../ui/search-input.tsx";
import { THREAT_KIND_LABELS, ThreatSourceNotices, useSourceNames } from "./threat-profile-page.tsx";

const route = getRouteApi("/threat-profiles");
/** Rows per "Show more"; the filter narrows the rest. */
const PAGE_SIZE = 200;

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
  const navigate = route.useNavigate();
  const list = useThreatProfileList();
  const sourceName = useSourceNames();
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const wanted = q.trim().toLowerCase();
  const items = list.data?.items ?? [];
  const sourceIds = [...new Set(items.map((p) => p.sourceId))].sort();
  const stats: HeroStat[] = COUNTED_KINDS.map((k) => ({
    label: KIND_PLURALS[k],
    value: list.data ? items.filter((p) => p.kind === k).length : "–",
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
        <SearchInput
          aria-label="Filter profiles by name or alias"
          placeholder="Name or alias, such as Fancy Bear"
          className="w-full max-w-xl"
          value={q}
          onChange={(e) =>
            navigate({ search: (s) => ({ ...s, q: e.target.value || undefined }), replace: true })
          }
        />
      </PageHero>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <fieldset className="max-w-full overflow-x-auto">
          <legend className="mb-1 font-semibold text-dense">Kind</legend>
          <div className="min-w-max">
            <SegmentedControl
              value={kind ?? "all"}
              options={[
                { value: "all" as const, label: "All" },
                ...THREAT_PROFILE_KINDS.map((k) => ({ value: k, label: KIND_PLURALS[k] })),
              ]}
              onChange={(next) =>
                navigate({
                  search: (s) => ({ ...s, kind: next === "all" ? undefined : next }),
                  replace: true,
                })
              }
            />
          </div>
        </fieldset>
        {sourceIds.length > 1 && (
          <fieldset className="max-w-full overflow-x-auto">
            <legend className="mb-1 font-semibold text-dense">Source</legend>
            <div className="min-w-max">
              <SegmentedControl
                value={source !== undefined && sourceIds.includes(source) ? source : "all"}
                options={[
                  { value: "all", label: "Both" },
                  ...sourceIds.map((id) => ({ value: id, label: sourceName(id) })),
                ]}
                onChange={(next) =>
                  navigate({
                    search: (s) => ({ ...s, source: next === "all" ? undefined : next }),
                    replace: true,
                  })
                }
              />
            </div>
          </fieldset>
        )}
      </div>
      <QueryState query={list} what="the threat profiles">
        {({ items }) => {
          const aliasOf = (p: (typeof items)[number]) =>
            wanted === "" || p.name.toLowerCase().includes(wanted)
              ? null
              : p.aliases.find((a) => a.toLowerCase().includes(wanted));
          const shown = items.filter(
            (p) =>
              (kind === undefined || p.kind === kind) &&
              (source === undefined || !sourceIds.includes(source) || p.sourceId === source) &&
              (p.name.toLowerCase().includes(wanted) || aliasOf(p) !== undefined),
          );
          if (shown.length === 0) {
            return (
              <EmptyState>
                {items.length === 0
                  ? "No threat profiles yet. They arrive with the next ATT&CK and MISP Syncs."
                  : wanted
                    ? `No profile has a name or alias like “${q.trim()}”.`
                    : "No profile of this kind."}
              </EmptyState>
            );
          }
          return (
            <div className="space-y-4">
              <p role="status" className="text-dense text-text-secondary">
                {shown.length === 1 ? "1 profile" : `${shown.length} profiles`}
              </p>
              <div className="overflow-x-auto rounded-card border border-hairline bg-surface">
                <table className="w-full min-w-[40rem] text-left text-dense">
                  <thead className="border-hairline border-b text-text-secondary">
                    <tr>
                      {["Name", "Kind", "ID", "Advisories", "Source"].map((h) => (
                        <th
                          key={h}
                          scope="col"
                          className={`px-3 py-2 font-semibold ${h === "Advisories" ? "text-right" : ""}`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {shown.slice(0, shownCount).map((p) => {
                      const alias = aliasOf(p);
                      return (
                        <tr key={`${p.sourceId} ${p.externalId}`}>
                          <th scope="row" className="px-3 py-1 font-medium">
                            <Link
                              to="/threat-profiles/$sourceId/$externalId"
                              params={{ sourceId: p.sourceId, externalId: p.externalId }}
                              className="inline-flex min-h-target items-center text-accent"
                            >
                              {p.name}
                            </Link>
                            {alias && (
                              <span className="block pb-1 font-normal text-text-secondary">
                                also known as {alias}
                              </span>
                            )}
                          </th>
                          <td className="px-3 py-1">
                            <span className="rounded-tag bg-page px-2 py-0.5 font-medium">
                              {THREAT_KIND_LABELS[p.kind]}
                            </span>
                          </td>
                          <td className="px-3 py-1 font-mono text-text-secondary">
                            {p.externalId}
                          </td>
                          <td className="px-3 py-1 text-right tabular-nums">{p.advisoryCount}</td>
                          <td className="px-3 py-1 text-text-secondary">
                            {sourceName(p.sourceId)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {shown.length > shownCount && (
                <button
                  type="button"
                  onClick={() => setShownCount(shownCount + PAGE_SIZE)}
                  className="inline-flex min-h-target items-center text-accent underline-offset-2 hover:underline"
                >
                  Show {Math.min(PAGE_SIZE, shown.length - shownCount)} more of{" "}
                  {shown.length - shownCount} left
                </button>
              )}
              <ThreatSourceNotices sourceIds={sourceIds} />
            </div>
          );
        }}
      </QueryState>
    </>
  );
}
