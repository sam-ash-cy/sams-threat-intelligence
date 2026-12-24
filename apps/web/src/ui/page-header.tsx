import type { ReactNode } from "react";

/**
 * The top of a page: one `<h1>`, an optional line above it (badges), the rest
 * under it (`children`), and page actions on the right.
 */
export function PageHeader({
  title,
  titleId,
  eyebrow,
  actions,
  children,
}: {
  title: ReactNode;
  /** The `<h1>` id, for a section that names itself by it. */
  titleId?: string;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-2">
        {eyebrow}
        <h1 id={titleId} className="font-semibold text-title">
          {title}
        </h1>
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
