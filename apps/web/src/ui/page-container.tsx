import type { ReactNode } from "react";

/**
 * The page's `<main>`, with the side padding. Each child is centred at the widest the
 * site goes; a `PageHero` breaks out to the full width of the window.
 */
export function PageContainer({ children }: { children: ReactNode }) {
  return (
    <main id="main" tabIndex={-1} className="px-4 pt-6 pb-2 *:mx-auto *:max-w-page lg:px-10">
      {children}
    </main>
  );
}
