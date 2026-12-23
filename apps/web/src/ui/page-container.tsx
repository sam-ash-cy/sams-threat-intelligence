import type { ReactNode } from "react";

/** The page's `<main>`: the widest the site goes, with the side padding (ADR-0056). */
export function PageContainer({ children }: { children: ReactNode }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page px-4 py-6">
      {children}
    </main>
  );
}
