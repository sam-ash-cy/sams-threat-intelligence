import { FIX_FIRST_EPSS_THRESHOLD, FIX_FIRST_TIER_LABELS, type FixFirstItem } from "@sti/core";
import { Fragment, type ReactNode, useRef } from "react";
import { useFixFirst } from "../api/api-queries.ts";
import { AdvisoryTableHead, AdvisoryTableRow } from "./advisory-table.tsx";
import { EmptyState, QueryState } from "./page-states.tsx";
import { PAGE_SIZE, Pagination, usePageNumber } from "./pagination.tsx";
import { SectionHeading } from "./section-heading.tsx";

/**
 * "Fix this first": sure Matches in tiers, each row with its
 * reasons, then the possible (keyword) Matches apart, and how it is ranked:
 * open above the list on its own page (`ruleOpen`), folded elsewhere.
 */
export function FixFirstList({
  params,
  empty,
  ruleOpen = false,
  preview = false,
}: {
  params: URLSearchParams;
  empty: ReactNode;
  ruleOpen?: boolean;
  /** The top of the list only, without pages: a box that links to the full list. */
  preview?: boolean;
}) {
  const page = usePageNumber("page");
  const possiblePage = usePageNumber("possiblePage");
  const query = useFixFirst(preview ? params : fixFirstPageParams(params, page, possiblePage));
  const size = Number(params.get("limit") ?? PAGE_SIZE);
  const sure = useRef<HTMLElement>(null);
  const possible = useRef<HTMLElement>(null);
  return (
    <QueryState query={query} what="the Fix this first list">
      {(list) => (
        <div className="space-y-4">
          {ruleOpen && <HowThisIsRanked method={list.method} open />}
          <section ref={sure} aria-label="Ranked" className="scroll-mt-24 space-y-3">
            {list.total === 0 ? (
              <EmptyState>{empty}</EmptyState>
            ) : list.items.length === 0 ? (
              <EmptyState>No rows on this page.</EmptyState>
            ) : (
              <RankedRows label="Fix this first" items={list.items} />
            )}
            {!preview && (
              <Pagination
                page={page}
                total={list.total}
                size={size}
                label="Fix this first"
                top={sure}
              />
            )}
          </section>
          {list.possibleTotal > 0 && (
            <section ref={possible} className="scroll-mt-24 space-y-2">
              <SectionHeading>Possibly affects</SectionHeading>
              <p className="text-text-secondary">
                These match only by a keyword in the text, not by a product identifier, so they may
                not affect it.
              </p>
              <RankedRows label="Possibly affects" items={list.possible} />
              {!preview && (
                <Pagination
                  page={possiblePage}
                  total={list.possibleTotal}
                  field="possiblePage"
                  size={size}
                  label="Possibly affects"
                  top={possible}
                />
              )}
            </section>
          )}
          {!ruleOpen && <HowThisIsRanked method={list.method} />}
        </div>
      )}
    </QueryState>
  );
}

/** The list's params for one page of each of its two lists, 25 rows unless `limit` says. */
export function fixFirstPageParams(params: URLSearchParams, page: number, possiblePage: number) {
  const paged = new URLSearchParams(params);
  const size = Number(params.get("limit") ?? PAGE_SIZE);
  paged.set("limit", String(size));
  if (page > 1) paged.set("offset", String((page - 1) * size));
  if (possiblePage > 1) paged.set("possibleOffset", String((possiblePage - 1) * size));
  return paged;
}

function RankedRows({ label, items }: { label: string; items: readonly FixFirstItem[] }) {
  return (
    <div className="@container overflow-hidden rounded-button border border-hairline bg-surface">
      <AdvisoryTableHead />
      <ol aria-label={label}>
        {items.map((item, i) => (
          <Fragment key={item.id}>
            {item.tier !== items[i - 1]?.tier && (
              <li className="border-divider border-b bg-surface-sunken px-4 py-1.5 font-semibold text-dense">
                Tier {item.tier}: {item.tierLabel}
              </li>
            )}
            {/* The reasons sit under the row, so the row drops its own bottom line. */}
            <li className="border-divider border-b bg-surface last:border-b-0 [&>a]:border-b-0">
              <AdvisoryTableRow advisory={item} />
              <p className="px-4 pb-3 text-dense text-text-secondary">
                Why: {item.reasons.join("; ")}.
              </p>
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}

const RULES = [
  "CISA lists it as known to be exploited (KEV).",
  "CISA's assessment (SSVC) says it is being exploited, though it is not in KEV yet.",
  `An exploit is likely or shown: the EPSS forecast is ${FIX_FIRST_EPSS_THRESHOLD} or more, CISA says proof of concept, or a Source links to exploit code.`,
  "CVSS 9.0 or more, or 7.0 or more and reachable over the network.",
  "Everything else.",
];

/** The rule in words; never a score the visitor cannot see. */
function HowThisIsRanked({ method, open = false }: { method: string; open?: boolean }) {
  const rule = (
    <div className="space-y-2">
      <ol className="list-decimal space-y-1 pl-5">
        {FIX_FIRST_TIER_LABELS.map((tierLabel, i) => (
          <li key={tierLabel}>
            <strong className="font-medium">{tierLabel}:</strong> {RULES[i]}
          </li>
        ))}
      </ol>
      <p>
        Within a tier, the highest EPSS forecast comes first, then the highest CVSS score, then the
        newest. A missing score sorts last and reads "no EPSS score", never zero. There is no hidden
        score.
      </p>
      <p className="text-text-secondary">
        Severity is not likelihood. EPSS is a forecast, not exploitation. An exploit link is not
        exploitation in the wild. KEV does not list every exploited flaw. Only advisories matched to
        a product by its identifier or name are ranked. Ranking rules version {method}.
      </p>
    </div>
  );
  if (open) {
    return (
      <section aria-label="How this is ranked" className="max-w-prose text-dense">
        <p className="mb-2">
          Advisories for these products, most urgent first. Each falls in the first tier it fits:
        </p>
        {rule}
      </section>
    );
  }
  return (
    <details className="rounded-control border border-hairline p-3 text-dense">
      <summary className="min-h-target cursor-pointer">How this is ranked</summary>
      <div className="mt-2">{rule}</div>
    </details>
  );
}
