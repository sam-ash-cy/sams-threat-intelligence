import type { ElementType, HTMLAttributes } from "react";

export type CardVariant = "default" | "compact" | "interactive" | "subtle";

const LOOK: Record<CardVariant, string> = {
  default: "rounded-card border-hairline bg-surface p-5",
  compact: "rounded-button border-hairline bg-surface p-3",
  interactive: "block rounded-card border-hairline bg-surface p-5 text-text hover:border-border",
  subtle: "rounded-button border-hairline bg-page p-3",
};

/** The class string, for a link or button that must itself be the card ("interactive"). */
export const cardClass = (variant: CardVariant = "default") => `border ${LOOK[variant]}`;

type CardProps = HTMLAttributes<HTMLElement> & {
  variant?: CardVariant;
  /** The element to render, so a card can be a `section`, `li` or `article`. */
  as?: ElementType;
};

/** A white box with a hairline edge and 16 px corners. The one card of the site. */
export function Card({ variant = "default", as: Tag = "div", className, ...rest }: CardProps) {
  return <Tag {...rest} className={`${cardClass(variant)} ${className ?? ""}`.trim()} />;
}
