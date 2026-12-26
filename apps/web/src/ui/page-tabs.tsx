import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/**
 * Tabs that live in the URL's `tab` field, so each tab can be linked to. Links
 * rather than a Radix tab widget, because each tab is its own address. The tab's content sits
 * in a box at least a screen tall, so a tab still loading never shortens the page and moves
 * the tabs under the reader's pointer.
 */
export function PageTabs<T extends string>({
  tabs,
  current,
  children,
}: {
  tabs: readonly { id: T; label: string }[];
  current: T;
  children: ReactNode;
}) {
  return (
    <>
      <nav aria-label="Sections" className="flex flex-wrap gap-1 border-hairline border-b">
        {tabs.map((t) => (
          <Link
            key={t.id}
            to="."
            search={(prev: Record<string, unknown>) => ({ ...prev, tab: t.id })}
            aria-current={t.id === current ? "page" : undefined}
            className={`-mb-px flex min-h-11 items-center border-b-[3px] px-3 font-semibold ${t.id === current ? "border-accent text-text" : "border-transparent text-text-secondary hover:text-text"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="min-h-screen [overflow-anchor:none]">{children}</div>
    </>
  );
}
