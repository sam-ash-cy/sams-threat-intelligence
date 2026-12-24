import { FIX_FIRST_EPSS_THRESHOLD, FIX_FIRST_TIER_LABELS, type FixFirstItem } from "@sti/core";
import { Fragment, type ReactNode } from "react";
import { useFixFirst } from "../api/api-queries.ts";
import { AdvisoryRow } from "./advisory-row.tsx";
import { EmptyState, QueryState } from "./page-states.tsx";
import { SectionHeading } from "./section-heading.tsx";

/**
 * "Fix this first" (ADR-0047): sure Matches in tiers, each row with its
 * reasons, then the possible (keyword) Matches apart, and how it is ranked.
 */
export function FixFirstList({ params, empty }: { params: URLSearchParams; empty: ReactNode }) {
  const query = useFixFirst(params);
  return (
    <QueryState query={query} what="the Fix this first list">
      {(list) => (
        <div className="space-y-4">
          {list.items.length === 0 ? (
            <EmptyState>{empty}</EmptyState>
          ) : (
            <RankedRows label="Fix this first" items={list.items} />
          )}
          {list.possible.length > 0 && (
            <section className="space-y-2">
              <SectionHeading>Possibly affects</SectionHeading>
              <p className="text-text-secondary">
                These match only by keyword, so they may not affect it (ADR-0005).
              </p>
              <RankedRows label="Possibly affects" items={list.possible} />
            </section>
          )}
          <HowThisIsRanked method={list.method} />
        </div>
      )}
    </QueryState>
  );
}

function RankedRows({ label, items }: { label: string; items: readonly FixFirstItem[] }) {
  return (
    <ol aria-label={label} className="overflow-hidden rounded-control border border-hairline">
      {items.map((item, i) => (
        <Fragment key={item.id}>
          {item.tier !== items[i - 1]?.tier && (
            <li className="border-hairline border-b bg-page px-3 py-1 font-medium text-xs">
              {item.tier} · {item.tierLabel}
            </li>
          )}
          {/* The reasons sit under the row, so the row drops its own bottom line. */}
          <li className="border-hairline border-b bg-surface [&>a]:border-b-0">
            <AdvisoryRow advisory={item} />
            <p className="px-3 py-1 text-text-secondary text-xs">{item.reasons.join(" · ")}</p>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}

const RULES = [
  "In the latest CISA KEV catalog.",
  "CISA SSVC says exploitation is active, and it is not in KEV.",
  `EPSS at or above ${FIX_FIRST_EPSS_THRESHOLD}, or CISA SSVC says proof of concept, or a reference is typed Exploit.`,
  "CVSS 9.0 or more, or 7.0 or more with a network attack vector.",
  "Everything else.",
];

function HowThisIsRanked({ method }: { method: string }) {
  return (
    <details className="rounded-control border border-hairline p-3 text-dense">
      <summary className="min-h-target cursor-pointer">How this is ranked</summary>
      <div className="mt-2 space-y-2">
        <ol className="list-decimal space-y-1 pl-5">
          {FIX_FIRST_TIER_LABELS.map((tierLabel, i) => (
            <li key={tierLabel}>
              <strong className="font-medium">{tierLabel}:</strong> {RULES[i]}
            </li>
          ))}
        </ol>
        <p>
          Within a tier: EPSS, highest first, then CVSS, then newest. A missing score sorts last and
          reads "no EPSS score", never zero. There is no hidden score.
        </p>
        <p className="text-text-secondary">
          Severity is not likelihood. EPSS is a forecast, not exploitation. An Exploit link is not
          exploitation in the wild. KEV does not list every exploited flaw. Only exact and name
          Matches are ranked. Method {method}.
        </p>
      </div>
    </details>
  );
}
