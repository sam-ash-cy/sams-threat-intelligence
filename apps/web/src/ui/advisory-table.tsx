import type { AdvisorySummary } from "@sti/core";
import { utcDay } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { ExploitedTag, FixedTag } from "./advisory-tags.tsx";
import { countOf } from "./count-text.ts";
import { CellLabel, type LinkRowColumns, linkRowClass } from "./link-row-table.tsx";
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

/** The Advisory table's columns, for `LinkRowTable`: narrower ones until the list is 768 px wide. */
export const advisoryColumns = (date: "published" | "exploited" = "published"): LinkRowColumns => ({
  widths:
    "@2xl:grid-cols-[2.5rem_minmax(0,1fr)_7rem_6rem_5.5rem_5.5rem] @3xl:grid-cols-[2.5rem_minmax(0,1fr)_10rem_9rem_7rem_7rem]",
  labels: [
    "Score",
    "Advisory",
    "Product",
    "Exploited",
    "Fix",
    date === "exploited" ? "Added to KEV" : "Published",
  ],
  dateLast: true,
});

const ROW = `${linkRowClass(advisoryColumns())} py-3 text-body`;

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
  const kevDay = advisory.exploitedAt && utcDay(advisory.exploitedAt);
  return (
    <Link to="/advisories/$id" params={{ id: advisory.id }} data-row="" className={ROW}>
      <SeverityScore severity={advisory.severity} score={advisory.cvssScore} />
      <span className="min-w-0 flex-1 basis-48">
        <span className="block font-mono font-semibold text-dense">{advisory.id}</span>
        <span className="line-clamp-2">{advisory.title}</span>
        {(advisory.zeroDay || named > 0) && (
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-dense text-text-secondary">
            {advisory.zeroDay && <span className="font-semibold text-text">Zero-day</span>}
            {named > 0 && <span>{countOf(named, "news item")}</span>}
          </span>
        )}
      </span>
      <span className="min-w-0 truncate text-dense text-text-secondary max-@2xl:basis-full">
        <CellLabel>Product</CellLabel>
        {shown.length > 0 ? shown.join(", ") : "No Product matched"}
        {more > 0 && ` and ${more} more`}
      </span>
      <span className="text-dense">
        {advisory.exploitedAt ? (
          <ExploitedTag />
        ) : (
          <span className="text-text-secondary">
            <CellLabel>Exploited</CellLabel>No
          </span>
        )}
      </span>
      <span className="text-dense">
        {advisory.fixStated === undefined ? null : advisory.fixStated ? (
          <FixedTag />
        ) : (
          <span className="text-text-secondary">
            <CellLabel>Fix</CellLabel>None stated
          </span>
        )}
      </span>
      <span className="text-dense text-text-secondary @2xl:text-right">
        {date === "exploited" && kevDay ? (
          <>
            <CellLabel>Added to KEV</CellLabel>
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
