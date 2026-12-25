import type { AdvisorySummary } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { ExploitedTag, FixedTag } from "./advisory-tags.tsx";
import { RelativeTime } from "./relative-time.tsx";
import { SeverityScore } from "./severity-score.tsx";

/** Product names shown before "and N more". */
const MAX_PRODUCTS = 2;

type RowAdvisory = AdvisorySummary & {
  bulletinCount?: number;
  /** Lists only: whether a Source states a fixed version. */
  fixStated?: boolean;
  zeroDay?: { statedBy: string; statedOn: string } | null;
};

/** The table's columns, from a 768 px wide list up; below that a row stacks. */
const COLUMNS =
  "@3xl:grid @3xl:grid-cols-[2.5rem_minmax(0,1fr)_10rem_9rem_7rem_7rem] @3xl:items-center @3xl:gap-4";

/** The column names over a list of `AdvisoryTableRow`s. Each row says its own, for screen readers. */
export function AdvisoryTableHead({ date = "published" }: { date?: "published" | "exploited" }) {
  return (
    <div
      aria-hidden="true"
      className={`hidden border-divider border-b bg-surface-sunken px-4 py-2.5 font-semibold text-[12px] text-text-secondary ${COLUMNS}`}
    >
      <span>Score</span>
      <span>Advisory</span>
      <span>Product</span>
      <span>Exploited</span>
      <span>Fix</span>
      <span>{date === "exploited" ? "Added to KEV" : "Published"}</span>
    </div>
  );
}

/**
 * One Advisory as one table row: score, ID and title (with zero-day and the news that names it),
 * the Products it affects, Exploited, whether a fix is stated, then the date. The whole row is
 * one link. `date="exploited"` shows the day CISA KEV added it: the Exploited page's order.
 */
export function AdvisoryTableRow({
  advisory,
  date = "published",
}: {
  advisory: RowAdvisory;
  date?: "published" | "exploited";
}) {
  const named = advisory.bulletinCount ?? 0;
  const shown = advisory.products.slice(0, MAX_PRODUCTS).map((p) => p.name);
  const more = advisory.products.length - shown.length;
  const kevDay = advisory.exploitedAt?.toISOString().slice(0, 10);
  return (
    <Link
      to="/advisories/$id"
      params={{ id: advisory.id }}
      data-row=""
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 border-divider border-b bg-surface px-4 py-3 text-body text-text last:border-b-0 hover:bg-[#f7f9ff] ${COLUMNS}`}
    >
      <SeverityScore severity={advisory.severity} score={advisory.cvssScore} />
      <span className="min-w-0 flex-1 basis-48">
        <span className="block font-mono font-semibold text-dense">{advisory.id}</span>
        <span className="line-clamp-2">{advisory.title}</span>
        {(advisory.zeroDay || named > 0) && (
          <span className="mt-0.5 block text-dense text-text-secondary">
            {advisory.zeroDay && <span className="font-semibold text-text">Zero-day</span>}
            {advisory.zeroDay && named > 0 && " · "}
            {named > 0 && (named === 1 ? "1 news item" : `${named} news items`)}
          </span>
        )}
      </span>
      <span className="min-w-0 truncate text-dense text-text-secondary max-@3xl:basis-full">
        <span className="sr-only">Product: </span>
        {shown.length > 0 ? shown.join(", ") : "No Product matched"}
        {more > 0 && ` and ${more} more`}
      </span>
      <span className="text-dense">
        {advisory.exploitedAt ? (
          <ExploitedTag />
        ) : (
          <span className="text-text-secondary">
            <span className="sr-only">Exploited: </span>No
          </span>
        )}
      </span>
      <span className="text-dense">
        {advisory.fixStated === undefined ? null : advisory.fixStated ? (
          <FixedTag />
        ) : (
          <span className="text-text-secondary">
            <span className="sr-only">Fix: </span>None stated
          </span>
        )}
      </span>
      <span className="text-dense text-text-secondary @3xl:text-right">
        {date === "exploited" && kevDay ? (
          <>
            <span className="@3xl:sr-only">Added to KEV </span>
            <time dateTime={kevDay} className="tabular-nums">
              {kevDay}
            </time>
          </>
        ) : (
          <RelativeTime iso={advisory.publishedAt?.toISOString() ?? null} />
        )}
      </span>
    </Link>
  );
}
