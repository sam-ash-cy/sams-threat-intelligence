import type { ReactNode } from "react";
import { SectionHeading } from "./section-heading.tsx";

/** A titled block of a page, without a box. Put a `Card` inside for a boxed one. */
export function PageSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <SectionHeading>{title}</SectionHeading>
      {children}
    </section>
  );
}
