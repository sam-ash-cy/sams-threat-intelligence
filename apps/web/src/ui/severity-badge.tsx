import type { PublisherKind, Severity } from "@sti/core";
import { Badge } from "./badge.tsx";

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
    <Badge>
      <span aria-hidden="true" className={look.colour}>
        {look.shape}
      </span>
      <span>{look.label}</span>
      {score != null && <span className="font-mono">{score.toFixed(1)}</span>}
      {score != null && cvssVersion && (
        <span className="text-text-secondary">(CVSS {cvssVersion})</span>
      )}
    </Badge>
  );
}

/**
 * Where the severity would be, a Bulletin shows this neutral label instead:
 * "Official" or "Vendor" when its feed's publisher is one (ADR-0042).
 */
export function BulletinLabel({ kind = null }: { kind?: PublisherKind | null }) {
  return (
    <Badge variant="muted">
      <span aria-hidden="true">▣</span>
      <span>{kind === "official" ? "Official" : kind === "vendor" ? "Vendor" : "Bulletin"}</span>
    </Badge>
  );
}
