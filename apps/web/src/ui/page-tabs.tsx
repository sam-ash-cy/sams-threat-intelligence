import { Link } from "@tanstack/react-router";

/**
 * Tabs that live in the URL's `tab` field, so each tab can be linked to. Links
 * rather than a Radix tab widget, because each tab is its own address.
 */
export function PageTabs<T extends string>({
  tabs,
  current,
}: {
  tabs: readonly { id: T; label: string }[];
  current: T;
}) {
  return (
    <nav aria-label="Sections" className="flex flex-wrap gap-1 border-hairline border-b">
      {tabs.map((t) => (
        <Link
          key={t.id}
          to="."
          search={(prev: Record<string, unknown>) => ({ ...prev, tab: t.id })}
          aria-current={t.id === current ? "page" : undefined}
          className={`-mb-px min-h-control border-b-2 px-3 py-1.5 ${t.id === current ? "border-text font-medium" : "border-transparent text-text-secondary"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
