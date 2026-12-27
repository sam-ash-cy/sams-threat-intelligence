import type { ReactNode } from "react";

export type BadgeVariant = "plain" | "muted" | "tag";

const LOOK: Record<BadgeVariant, string> = {
  plain: "gap-1.5",
  muted: "gap-1.5 text-text-secondary",
  /** A filled tag, such as the kind of a threat profile. */
  tag: "rounded-tag bg-page px-2 py-0.5 font-medium",
};

/**
 * The layout every badge shares: one line, icon or shape then word. It has no
 * meaning of its own; `BulletinLabel` and `CategoryCard` add theirs.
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
