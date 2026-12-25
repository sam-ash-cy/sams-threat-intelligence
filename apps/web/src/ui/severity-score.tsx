import type { PublisherKind, Severity } from "@sti/core";
import type { ReactNode } from "react";
import { SEVERITY_LABELS } from "../filters/advisory-filters.ts";
import { Badge } from "./badge.tsx";

const FILL: Record<Severity, string> = {
  critical: "bg-critical text-on-navy",
  high: "bg-high text-on-navy",
  medium: "bg-medium text-on-navy",
  low: "bg-low text-on-navy",
  unscored: "bg-unscored text-text-secondary",
};
const SIZE = {
  large: "size-10 rounded-control text-[15px]",
  medium: "size-8 rounded-[9px] text-[12px]",
  small: "h-6 min-w-6.5 px-1.5 rounded-[7px] text-[12px]",
} as const;

/**
 * Severity as a coloured square holding the CVSS score (or `children`, such as a count or
 * "9+"). The number reads without colour; the word is there for screen readers and as a tooltip.
 */
export function SeverityScore({
  severity,
  score,
  size = "large",
  children,
}: {
  severity: Severity;
  score?: number | null | undefined;
  size?: keyof typeof SIZE;
  children?: ReactNode;
}) {
  const word = SEVERITY_LABELS[severity];
  const shown = children ?? (score == null ? "–" : String(score));
  return (
    <span
      title={word}
      className={`inline-flex shrink-0 items-center justify-center font-bold font-mono ${SIZE[size]} ${FILL[severity]}`}
    >
      <span className="sr-only">{`${word}${children === undefined && score != null ? ", score " : " "}`}</span>
      <span aria-hidden={children === undefined && score == null ? true : undefined}>{shown}</span>
    </span>
  );
}

/**
 * Where the severity would be, a Bulletin shows this neutral label instead:
 * "Official" or "Vendor" when its feed's publisher is one.
 */
export function BulletinLabel({ kind = null }: { kind?: PublisherKind | null }) {
  return (
    <Badge variant="muted">
      <span aria-hidden="true">▣</span>
      <span>{kind === "official" ? "Official" : kind === "vendor" ? "Vendor" : "News"}</span>
    </Badge>
  );
}
