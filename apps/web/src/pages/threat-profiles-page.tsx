import { FIXED_PAGE_TITLES, THREAT_PROFILE_KINDS, type ThreatProfileKind } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useThreatProfileList } from "../api/api-queries.ts";
import { Chip } from "../ui/chip.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SearchInput } from "../ui/search-input.tsx";
import { THREAT_KIND_LABELS, ThreatSourceNotices, useSourceNames } from "./threat-profile-page.tsx";

const route = getRouteApi("/threat-profiles");
/** Rows per "Show more"; the filter narrows the rest. */
const PAGE_SIZE = 200;

/**
 * `/threat-profiles`: threat actors, malware, tools, campaigns and techniques
 * by name, each as one Source describes it (ADR-0052), filtered by kind and
 * by name or alias, with each Source's licence notice.
 */
export function ThreatProfilesPage() {
  usePageTitle(FIXED_PAGE_TITLES["/threat-profiles"]);
  const { kind, q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  const list = useThreatProfileList(kind);
  const sourceName = useSourceNames();
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const wanted = q.trim().toLowerCase();
  const setKind = (next: ThreatProfileKind | undefined) =>
    navigate({ search: (s) => ({ ...s, kind: next }), replace: true });

  return (
    <div className="space-y-4">
      <PageHeader title="Threat profiles">
        <p className="text-text-secondary">
          Threat actors, malware, tools, campaigns and techniques, as each data source describes
          them. Profiles from two sources are never merged by name.
        </p>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2">
        <Chip pressed={kind === undefined} onClick={() => setKind(undefined)}>
          All
        </Chip>
        {THREAT_PROFILE_KINDS.map((k) => (
          <Chip key={k} pressed={kind === k} onClick={() => setKind(kind === k ? undefined : k)}>
            {THREAT_KIND_LABELS[k]}
          </Chip>
        ))}
        <SearchInput
          aria-label="Filter profiles by name or alias"
          placeholder="Name or alias, such as Fancy Bear"
          className="w-full sm:w-64"
          value={q}
          onChange={(e) =>
            navigate({ search: (s) => ({ ...s, q: e.target.value || undefined }), replace: true })
          }
        />
      </div>
      <QueryState query={list} what="the threat profiles">
        {({ items }) => {
          const aliasOf = (p: (typeof items)[number]) =>
            wanted === "" || p.name.toLowerCase().includes(wanted)
              ? null
              : p.aliases.find((a) => a.toLowerCase().includes(wanted));
          const shown = items.filter(
            (p) => p.name.toLowerCase().includes(wanted) || aliasOf(p) !== undefined,
          );
          if (shown.length === 0) {
            return (
              <EmptyState>
                {items.length === 0
                  ? "No threat profiles yet. They arrive with the next ATT&CK and MISP Syncs."
                  : `No profile has a name or alias like “${q.trim()}”.`}
              </EmptyState>
            );
          }
          return (
            <>
              <p role="status" className="text-dense text-text-secondary">
                {shown.length === 1 ? "1 profile" : `${shown.length} profiles`}
              </p>
              <ul className="divide-y divide-hairline border-hairline border-y">
                {shown.slice(0, shownCount).map((p) => {
                  const alias = aliasOf(p);
                  return (
                    <li
                      key={`${p.sourceId} ${p.externalId}`}
                      className="flex flex-wrap items-baseline gap-x-3 py-2"
                    >
                      <Link
                        to="/threat-profiles/$sourceId/$externalId"
                        params={{ sourceId: p.sourceId, externalId: p.externalId }}
                        className="inline-flex min-h-target items-center font-medium text-accent"
                      >
                        {p.name}
                      </Link>
                      {alias && <span>also known as {alias}</span>}
                      <span className="text-dense text-text-secondary">
                        {THREAT_KIND_LABELS[p.kind]}, from {sourceName(p.sourceId)}
                      </span>
                    </li>
                  );
                })}
              </ul>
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
              <ThreatSourceNotices sourceIds={[...new Set(items.map((p) => p.sourceId))]} />
            </>
          );
        }}
      </QueryState>
    </div>
  );
}
