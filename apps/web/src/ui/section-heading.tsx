import type { ReactNode } from "react";

/** A heading inside a page. Level 2 titles a section; level 3 a muted group inside it. */
export function SectionHeading({
  level = 2,
  id,
  children,
}: {
  level?: 2 | 3;
  /** For `aria-labelledby` on the section it heads. */
  id?: string;
  children: ReactNode;
}) {
  return level === 2 ? (
    <h2 id={id} className="mb-2 font-medium">
      {children}
    </h2>
  ) : (
    <h3 id={id} className="mb-1 text-dense text-text-secondary">
      {children}
    </h3>
  );
}
