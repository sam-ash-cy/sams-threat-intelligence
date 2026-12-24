import type { AdvisorySummary } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { ExploitedBadge } from "./exploited-badge.tsx";
import { RelativeTime } from "./relative-time.tsx";
import { SeverityBadge } from "./severity-badge.tsx";

/** Product names shown before "and N more" (ADR-0016). */
const MAX_PRODUCTS = 2;

type RowAdvisory = AdvisorySummary & {
  bulletinCount?: number;
  /** Lists only: whether a Source states a fixed version. */
  fixStated?: boolean;
  zeroDay?: { statedBy: string; statedOn: string } | null;
};

/**
 * One Advisory as one line, in the fixed order: severity, ID, title, the
 * Products it affects, Exploited and zero-day, whether a fix is stated, news
 * that names it, then the date. The whole row is one link (ADR-0016,
 * ADR-0042). `date="exploited"` shows the day CISA KEV added it instead of
 * the published time: the Exploited page's order.
 */
export function AdvisoryRow({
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
      className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-hairline border-b bg-surface px-3 py-2 text-dense hover:bg-page md:flex-nowrap"
    >
      <span className="w-36 shrink-0">
        <SeverityBadge severity={advisory.severity} score={advisory.cvssScore} />
      </span>
      <span className="w-40 shrink-0 truncate font-mono">{advisory.id}</span>
      <span className="line-clamp-2 min-w-0 flex-1 basis-full md:basis-auto">{advisory.title}</span>
      {shown.length > 0 && (
        <span className="max-w-48 shrink-0 truncate text-text-secondary">
          {shown.join(", ")}
          {more > 0 && ` and ${more} more`}
        </span>
      )}
      {advisory.exploitedAt && <ExploitedBadge />}
      {advisory.zeroDay && <span className="shrink-0 font-medium">Zero-day</span>}
      {advisory.fixStated !== undefined && (
        <span className="shrink-0 text-text-secondary">
          {advisory.fixStated ? "Fix stated" : "No fix stated"}
        </span>
      )}
      {named > 0 && (
        <span className="shrink-0 text-text-secondary">
          {named === 1 ? "1 news item" : `${named} news items`}
        </span>
      )}
      <span className="ml-auto shrink-0 text-text-secondary">
        {date === "exploited" && kevDay ? (
          <>
            Added to KEV{" "}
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
