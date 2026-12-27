import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  readAdminSources,
  readMergeConflicts,
  readPossibleMatches,
  readSourceSkips,
  readWaitingSuggestions,
} from "../api/admin-review-requests.ts";
import { readThreatLinkCandidates } from "../api/admin-threat-requests.ts";
import { cardClass } from "../ui/card.tsx";
import { countOf, countText } from "../ui/count-text.ts";
import { PageSection } from "../ui/page-section.tsx";

type AdminPath =
  | "/admin/matches"
  | "/admin/sources"
  | "/admin/suggestions"
  | "/admin/conflicts"
  | "/admin/threats";
type Item = {
  label: string;
  query: UseQueryResult<unknown>;
  count: number | undefined;
  to: AdminPath;
  hash: string;
};

/**
 * What waits for the Admin, each with a count and its queue. Read from the same
 * lists the queues show, so the counts never disagree with them.
 */
export function useAdminAttention() {
  const sources = useQuery({ queryKey: ADMIN_KEYS.sources, queryFn: readAdminSources });
  const matches = useQuery({ queryKey: ADMIN_KEYS.matches, queryFn: readPossibleMatches });
  const mentions = useQuery({
    queryKey: ADMIN_KEYS.threatLinks,
    queryFn: readThreatLinkCandidates,
  });
  const suggestions = useQuery({
    queryKey: ADMIN_KEYS.suggestions,
    queryFn: readWaitingSuggestions,
  });
  const conflicts = useQuery({ queryKey: ADMIN_KEYS.mergeConflicts, queryFn: readMergeConflicts });
  const skips = useQuery({ queryKey: ADMIN_KEYS.sourceSkips, queryFn: readSourceSkips });
  const sourceItems = sources.data?.items;
  const items: Item[] = [
    {
      label: "Data sources failing or needing a key",
      query: sources,
      count: sourceItems?.filter((s) => s.status === "failing" || s.status === "needs-key").length,
      to: "/admin/sources",
      hash: "sources",
    },
    {
      label: "Possible Matches to confirm or reject",
      query: matches,
      count: matches.data?.items.length,
      to: "/admin/matches",
      hash: "matches",
    },
    {
      label: "Suggestions from visitors",
      query: suggestions,
      count: suggestions.data?.items.length,
      to: "/admin/suggestions",
      hash: "suggestions",
    },
    {
      label: "Merge conflicts holding Advisories back",
      query: conflicts,
      count: conflicts.data?.items.length,
      to: "/admin/conflicts",
      hash: "conflicts",
    },
    {
      label: "Threat profile mentions to review",
      query: mentions,
      count: mentions.data?.items.length,
      to: "/admin/threats",
      hash: "mentions",
    },
    {
      label: "Data source terms to review",
      query: sources,
      count: sourceItems?.filter((s) => s.terms !== null && s.terms.review !== "reviewed").length,
      to: "/admin/sources",
      hash: "sources",
    },
    {
      label: "Days and records skipped by Syncs",
      query: skips,
      count: skips.data?.items.length,
      to: "/admin/sources",
      hash: "skips",
    },
  ];
  const loaded = items.every((i) => i.count !== undefined || i.query.isError);
  const waiting = items.filter((i) => (i.count ?? 0) > 0);
  // What waits comes first; the rest stay, so the Admin sees they were checked.
  const ordered = [...waiting, ...items.filter((i) => !waiting.includes(i))];
  const counts = {
    matches: matches.data?.items.length,
    suggestions: suggestions.data?.items.length,
    conflicts: conflicts.data?.items.length,
    failing: items[0]?.count,
  };
  return { items: ordered, loaded, waiting: waiting.length, counts };
}

/** The Admin's first screen: every queue, what waits first. */
export function NeedsAttention() {
  const { items: ordered, loaded, waiting } = useAdminAttention();
  return (
    <PageSection id="attention" title="Needs attention">
      <p aria-live="polite">
        {!loaded
          ? "Checking the queues."
          : waiting === 0
            ? "Nothing needs you today."
            : `${countOf(waiting, "thing needs", "things need")} you today.`}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {ordered.map((i) => (
          <li key={i.label}>
            <Link
              to={i.to}
              hash={i.hash}
              className={`${cardClass("interactive")} flex items-center gap-3`}
            >
              <span
                className={`min-w-10 text-right font-semibold text-heading tabular-nums ${i.count ? "" : "text-text-secondary"}`}
              >
                {i.query.isError ? "?" : countText(i.count)}
              </span>
              <span className="min-w-0 flex-1">
                {i.label}
                {i.query.isError && (
                  <span className="block text-dense text-text-secondary">Could not load.</span>
                )}
              </span>
              <ChevronRight size={16} aria-hidden="true" className="text-text-secondary" />
            </Link>
          </li>
        ))}
      </ul>
    </PageSection>
  );
}
