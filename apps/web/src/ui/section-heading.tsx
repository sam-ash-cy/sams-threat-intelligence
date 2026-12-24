import type { ReactNode } from "react";

/** A heading inside a page. Level 2 titles a section; level 3 a muted group inside it. */
export function SectionHeading({ level = 2, children }: { level?: 2 | 3; children: ReactNode }) {
  return level === 2 ? (
    <h2 className="mb-2 font-medium">{children}</h2>
  ) : (
    <h3 className="mb-1 text-dense text-text-secondary">{children}</h3>
  );
}
