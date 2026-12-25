import { type ProductPageResponse, SEVERITIES } from "@sti/core";
import { SEVERITY_LABELS } from "../filters/advisory-filters.ts";
import { Card } from "./card.tsx";
import { SeverityScore } from "./severity-score.tsx";

/** "3%", or "under 1%" so a few Exploited never read as none. */
export function shareText(part: number, whole: number): string {
  if (whole === 0) return "0%";
  const percent = Math.round((part / whole) * 100);
  return part > 0 && percent === 0 ? "under 1%" : `${percent}%`;
}

const BAR: Record<(typeof SEVERITIES)[number], string> = {
  critical: "bg-critical",
  high: "bg-high",
  medium: "bg-medium",
  low: "bg-low",
  unscored: "bg-unscored",
};

/** The last this many years show as bars; older ones only in the totals. */
const YEARS_SHOWN = 10;

/**
 * A Product's Advisories counted, by severity and per year (roadmap step 11), as two
 * bar charts whose numbers are written out, so they read without the bars. Exact and
 * name Matches only, as Fix this first ranks them. Nothing when it has no Advisories.
 */
export function ProductStats({ stats }: { stats: ProductPageResponse["stats"] }) {
  if (stats.advisories === 0) return null;
  const years = stats.byYear.slice(-YEARS_SHOWN);
  const most = Math.max(1, ...years.map((y) => y.advisories));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card as="section" aria-labelledby="by-severity" className="space-y-3">
        <h2 id="by-severity" className="font-semibold text-heading">
          By severity
        </h2>
        <p className="text-dense text-text-secondary">
          {stats.advisories.toLocaleString("en")}{" "}
          {stats.advisories === 1 ? "advisory" : "advisories"},{" "}
          {stats.exploited.toLocaleString("en")} known to be exploited (
          {shareText(stats.exploited, stats.advisories)}, in CISA KEV).
        </p>
        <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-pill bg-hairline">
          {SEVERITIES.map((s) => (
            <span
              key={s}
              className={BAR[s]}
              style={{ width: `${(stats.bySeverity[s] / stats.advisories) * 100}%` }}
            />
          ))}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {SEVERITIES.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <SeverityScore severity={s} size="small">
                {stats.bySeverity[s].toLocaleString("en")}
              </SeverityScore>
              <span aria-hidden="true" className="text-dense">
                {SEVERITY_LABELS[s]}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <Card as="section" aria-labelledby="by-year" className="space-y-3">
        <h2 id="by-year" className="font-semibold text-heading">
          By year published
        </h2>
        <ul className="flex h-36 items-end gap-1.5">
          {years.map((y) => (
            <li
              key={y.year}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="text-[11px] text-text-secondary tabular-nums">{y.advisories}</span>
              <span
                aria-hidden="true"
                className="flex w-full max-w-8 flex-col justify-end overflow-hidden rounded-t-[4px] bg-accent"
                style={{ height: `${(y.advisories / most) * 100}%` }}
              >
                <span
                  className="bg-exploited"
                  style={{ height: `${(y.exploited / Math.max(1, y.advisories)) * 100}%` }}
                />
              </span>
              <span className="text-[11px] text-text-secondary tabular-nums">
                {String(y.year).slice(-2)}
                <span className="sr-only">
                  {` (${y.year}): ${y.advisories} advisories, ${y.exploited} exploited`}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="flex flex-wrap gap-x-4 text-dense text-text-secondary">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-accent" /> Advisories
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-exploited" /> Of them
            exploited
          </span>
        </p>
      </Card>
    </div>
  );
}
