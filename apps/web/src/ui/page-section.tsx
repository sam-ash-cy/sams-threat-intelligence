import type { ReactNode } from "react";
import { SectionHeading } from "./section-heading.tsx";

/** A titled block of a page, without a box. Put a `Card` inside for a boxed one. */
export function PageSection({
  title,
  id,
  children,
}: {
  title: string;
  /** For a link straight to this section (`#id`). */
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 space-y-2">
      <SectionHeading>{title}</SectionHeading>
      {children}
    </section>
  );
}
