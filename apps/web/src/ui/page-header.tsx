import type { ReactNode } from "react";

/**
 * The top of a page: one `<h1>`, an optional line above it (badges), the rest
 * under it (`children`), and page actions on the right.
 */
export function PageHeader({
  title,
  eyebrow,
  actions,
  children,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-2">
        {eyebrow}
        <h1 className="font-semibold text-title">{title}</h1>
        {children}
      </div>
      {actions}
    </header>
  );
}
