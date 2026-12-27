import { type ReactNode, useId } from "react";
import { Card } from "./card.tsx";
import { GlyphIcon, type HeroGlyph } from "./icons.tsx";

/** A card with a heading of its own, which names it for screen readers. */
export function CardSection({
  title,
  glyph,
  glyphBox = false,
  beside,
  className = "space-y-2",
  children,
}: {
  title: ReactNode;
  /** A small drawing before the title. */
  glyph?: HeroGlyph;
  /** Draw it larger, in a square of its own. */
  glyphBox?: boolean;
  /** On the title's line, at its other end: a link to the whole list. */
  beside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const heading = (
    <h2
      id={id}
      className={`font-semibold text-heading ${glyph ? `flex items-center ${glyphBox ? "gap-3" : "gap-2"}` : ""}`.trim()}
    >
      {glyph && glyphBox && (
        <span className="grid size-10 shrink-0 place-items-center rounded-button bg-page text-accent">
          <GlyphIcon glyph={glyph} />
        </span>
      )}
      {glyph && !glyphBox && <GlyphIcon glyph={glyph} size={18} />}
      {title}
    </h2>
  );
  return (
    <Card as="section" aria-labelledby={id} className={className}>
      {beside ? (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          {heading}
          {beside}
        </div>
      ) : (
        heading
      )}
      {children}
    </Card>
  );
}
