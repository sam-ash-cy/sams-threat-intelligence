import { SEVERITIES, type Severity } from "@sti/core";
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
  label,
}: {
  bySeverity: Record<Severity, number>;
  /** What is counted, for screen readers: "Advisories of WordPress by severity". */
  label: string;
}) {
  const shown = SEVERITIES.filter((s) => bySeverity[s] > 0);
  if (shown.length === 0)
    return (
      <span className="text-text-secondary">
        –<span className="sr-only">No advisories</span>
      </span>
    );
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1">
      {shown.map((s) => (
        <li key={s}>
          <SeverityScore severity={s} size="small">
            {bySeverity[s].toLocaleString("en")}
          </SeverityScore>
        </li>
      ))}
    </ul>
  );
}
