import type { Severity } from "@sti/core";

// A small coloured shape plus the word, so colour is never the only signal (ADR-0016).
const LOOK: Record<Severity, { shape: string; label: string; colour: string }> = {
  critical: { shape: "◆", label: "Critical", colour: "text-critical" },
  high: { shape: "▲", label: "High", colour: "text-high" },
  medium: { shape: "●", label: "Medium", colour: "text-medium" },
  low: { shape: "○", label: "Low", colour: "text-text-secondary" },
  unscored: { shape: "–", label: "Unscored", colour: "text-text-secondary" },
};

export function SeverityBadge({
  severity,
  score,
  cvssVersion,
}: {
  severity: Severity;
  score?: number | null | undefined;
  cvssVersion?: string | null | undefined;
}) {
  const look = LOOK[severity];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden="true" className={look.colour}>
        {look.shape}
      </span>
      <span>{look.label}</span>
      {score != null && <span className="font-mono">{score.toFixed(1)}</span>}
      {score != null && cvssVersion && (
        <span className="text-text-secondary">(CVSS {cvssVersion})</span>
      )}
    </span>
  );
}

/** Where the severity would be, a Bulletin shows this neutral label instead. */
export function BulletinLabel() {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-text-secondary">
      <span aria-hidden="true">▣</span>
      <span>Bulletin</span>
    </span>
  );
}
