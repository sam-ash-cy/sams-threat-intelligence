import { type ProductPageResponse, SEVERITIES } from "@sti/core";
import { SEVERITY_LABELS } from "../filters/advisory-filters.ts";
import { SeverityScore } from "./severity-score.tsx";

/** "3%", or "under 1%" so a few Exploited never read as none. */
export function shareText(part: number, whole: number): string {
  if (whole === 0) return "0%";
  const percent = Math.round((part / whole) * 100);
  return part > 0 && percent === 0 ? "under 1%" : `${percent}%`;
}

const head = "py-1 pr-3 font-normal";

/**
 * A Product's Advisories counted: in all, the share Exploited, by severity
 * and per year (roadmap step 11). Exact and name Matches only, as Fix this
 * first ranks them. Nothing when it has no Advisories.
 */
export function ProductStats({ stats }: { stats: ProductPageResponse["stats"] }) {
  if (stats.advisories === 0) return null;
  return (
    <section aria-label="Advisory counts" className="space-y-3">
      <p>
        <span className="tabular-nums">{stats.advisories}</span>{" "}
        {stats.advisories === 1 ? "advisory" : "advisories"},{" "}
        <span className="tabular-nums">{stats.exploited}</span> known to be exploited (
        {shareText(stats.exploited, stats.advisories)}, in CISA KEV).
      </p>
      <ul aria-label="By severity" className="flex flex-wrap gap-x-4 gap-y-1">
        {SEVERITIES.map((s) => (
          <li key={s} className="flex items-center gap-1">
            <SeverityScore severity={s} size="small">
              {stats.bySeverity[s]}
            </SeverityScore>
            <span aria-hidden="true">{SEVERITY_LABELS[s]}</span>
          </li>
        ))}
      </ul>
      <details className="text-dense">
        <summary className="min-h-target cursor-pointer">Per year</summary>
        <table className="mt-2 border-collapse text-left">
          <caption className="sr-only">Advisories and Exploited ones per year published</caption>
          <thead className="text-text-secondary">
            <tr>
              <th scope="col" className={head}>
                Year
              </th>
              <th scope="col" className={head}>
                Advisories
              </th>
              <th scope="col" className={head}>
                Exploited
              </th>
            </tr>
          </thead>
          <tbody>
            {[...stats.byYear].reverse().map((y) => (
              <tr key={y.year} className="border-hairline border-t">
                <th scope="row" className="py-1 pr-3 font-normal tabular-nums">
                  {y.year}
                </th>
                <td className="py-1 pr-3 tabular-nums">{y.advisories}</td>
                <td className="py-1 pr-3 tabular-nums">
                  {y.exploited}
                  {y.exploited > 0 && (
                    <span className="text-text-secondary">
                      {" "}
                      ({shareText(y.exploited, y.advisories)})
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
