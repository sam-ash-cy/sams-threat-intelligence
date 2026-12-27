import { SEVERITIES, type Severity } from "@sti/core";
import { countText } from "./count-text.ts";
import { SeverityScore } from "./severity-score.tsx";

/** The total of a `bySeverity` count. */
export const totalOf = (bySeverity: Record<Severity, number>) =>
  SEVERITIES.reduce((sum, s) => sum + bySeverity[s], 0);

/**
 * How many Advisories of each severity, as small coloured squares holding the count,
 * worst first. Severities with none are left out; with none at all, a dash.
 */
export function SeverityCounts({
  bySeverity,
  of,
}: {
  bySeverity: Record<Severity, number>;
  /** Whose Advisories these are, for screen readers: "WordPress". */
  of: string;
}) {
  const shown = SEVERITIES.filter((s) => bySeverity[s] > 0);
  if (shown.length === 0)
    return (
      <span className="text-text-secondary">
        –<span className="sr-only">No advisories</span>
      </span>
    );
  return (
    <ul aria-label={`Advisories of ${of} by severity`} className="flex flex-wrap gap-1">
      {shown.map((s) => (
        <li key={s}>
          <SeverityScore severity={s} size="small">
            {countText(bySeverity[s])}
          </SeverityScore>
        </li>
      ))}
    </ul>
  );
}
