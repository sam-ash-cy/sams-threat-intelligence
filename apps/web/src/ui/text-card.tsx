import type { ReactNode } from "react";
import { CardSection } from "./card-section.tsx";
import type { HeroGlyph } from "./icons.tsx";

/** A titled card of plain paragraphs, as on the About, privacy and terms pages. */
export function TextCard({
  title,
  glyph,
  children,
}: {
  title: string;
  glyph?: HeroGlyph;
  children: ReactNode;
}) {
  return (
    <CardSection
      title={title}
      className={glyph ? "space-y-3" : "space-y-2"}
      {...(glyph && { glyph, glyphBox: true })}
    >
      <div className="space-y-2 text-body text-text-secondary">{children}</div>
    </CardSection>
  );
}

/** Bullet points inside running text. */
export const BulletPoints = ({ children }: { children: ReactNode }) => (
  <ul className="list-disc space-y-1 pl-5">{children}</ul>
);
