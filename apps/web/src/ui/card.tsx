import type { ElementType, HTMLAttributes } from "react";

export type CardVariant = "default" | "compact" | "interactive" | "subtle";

const LOOK: Record<CardVariant, string> = {
  default: "border-hairline bg-surface p-4",
  compact: "border-hairline bg-surface p-2",
  interactive: "block border-hairline bg-surface p-4 hover:border-border",
  subtle: "border-hairline bg-page p-3",
};

/** The class string, for a link or button that must itself be the card ("interactive"). */
export const cardClass = (variant: CardVariant = "default") =>
  `rounded-control border ${LOOK[variant]}`;

type CardProps = HTMLAttributes<HTMLElement> & {
  variant?: CardVariant;
  /** The element to render, so a card can be a `section`, `li` or `article`. */
  as?: ElementType;
};

/** A bordered box on the surface colour. The one card of the site (ADR-0056). */
export function Card({ variant = "default", as: Tag = "div", className, ...rest }: CardProps) {
  return <Tag {...rest} className={`${cardClass(variant)} ${className ?? ""}`.trim()} />;
}
