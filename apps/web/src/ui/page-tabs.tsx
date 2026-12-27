import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** The look of one tab: a link, marked `aria-current` when it is the page shown. */
export const TAB =
  "-mb-px flex min-h-11 items-center border-transparent border-b-[3px] px-3 font-semibold text-text-secondary hover:text-text aria-[current=page]:border-accent aria-[current=page]:text-text";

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
            className={TAB}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="min-h-screen [overflow-anchor:none]">{children}</div>
    </>
  );
}
