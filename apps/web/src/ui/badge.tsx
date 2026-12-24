import type { ReactNode } from "react";

export type BadgeVariant = "plain" | "muted";

const LOOK: Record<BadgeVariant, string> = {
  plain: "gap-1.5",
  muted: "gap-1.5 text-text-secondary",
};

/**
 * The layout every badge shares: one line, icon or shape then word. It has no
 * meaning of its own; `SeverityBadge` and `ExploitedBadge` add theirs (ADR-0056).
 */
export function Badge({
  variant = "plain",
  children,
}: {
  variant?: BadgeVariant;
  children: ReactNode;
}) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap ${LOOK[variant]}`}>
      {children}
    </span>
  );
}
