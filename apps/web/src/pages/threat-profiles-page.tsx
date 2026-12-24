import { FIXED_PAGE_TITLES, THREAT_PROFILE_KINDS, type ThreatProfileKind } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useThreatProfileList } from "../api/api-queries.ts";
import { Card } from "../ui/card.tsx";
import { Chip } from "../ui/chip.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SearchInput } from "../ui/search-input.tsx";
import { THREAT_KIND_LABELS, ThreatSourceNotices } from "./threat-profile-page.tsx";

const route = getRouteApi("/threat-profiles");
/** More rows than anyone scans; the name filter narrows the rest. */
const MAX_SHOWN = 300;

/**
 * `/threat-profiles`: threat actors, malware, tools, campaigns and techniques
 * by name, each as one Source describes it (ADR-0052), filtered by kind and
 * name, with each Source's licence notice.
 */
export function ThreatProfilesPage() {
  usePageTitle(FIXED_PAGE_TITLES["/threat-profiles"]);
  const { kind, q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  const list = useThreatProfileList(kind);
  const wanted = q.trim().toLowerCase();
  const setKind = (next: ThreatProfileKind | undefined) =>
    navigate({ search: (s) => ({ ...s, kind: next }), replace: true });

  return (
    <div className="space-y-4">
      <PageHeader title="Threat profiles">
        <p className="text-text-secondary">
          Reference profiles as each Source describes them. Profiles from two Sources are never
          merged by name.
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
          aria-label="Filter profiles by name"
          placeholder="Filter by name"
          className="w-full sm:w-64"
          value={q}
          onChange={(e) =>
            navigate({ search: (s) => ({ ...s, q: e.target.value || undefined }), replace: true })
          }
        />
      </div>
      <QueryState query={list} what="the threat profiles">
        {({ items }) => {
          const shown = items.filter((p) => p.name.toLowerCase().includes(wanted));
          if (shown.length === 0) {
            return (
              <EmptyState>
                {items.length === 0
                  ? "No threat profiles yet. They arrive with the next ATT&CK and MISP Syncs."
                  : "No profile has that name."}
              </EmptyState>
            );
          }
          return (
            <>
              <Card as="ul" className="divide-y divide-hairline">
                {shown.slice(0, MAX_SHOWN).map((p) => (
                  <li
                    key={`${p.sourceId} ${p.externalId}`}
                    className="flex flex-wrap items-baseline gap-x-3 py-2 first:pt-0 last:pb-0"
                  >
                    <Link
                      to="/threat-profiles/$sourceId/$externalId"
                      params={{ sourceId: p.sourceId, externalId: p.externalId }}
                      className="font-medium text-accent"
                    >
                      {p.name}
                    </Link>
                    <span className="text-text-secondary text-xs">
                      {THREAT_KIND_LABELS[p.kind]} · {p.sourceId}
                    </span>
                  </li>
                ))}
              </Card>
              {shown.length > MAX_SHOWN && (
                <p className="text-text-secondary">
                  Showing {MAX_SHOWN} of {shown.length}. Filter by name to see the rest.
                </p>
              )}
              <ThreatSourceNotices sourceIds={[...new Set(items.map((p) => p.sourceId))]} />
            </>
          );
        }}
      </QueryState>
    </div>
  );
}
