import { Link } from "@tanstack/react-router";
import { CategoriesMenu } from "./categories-menu.tsx";
import { SearchPalette } from "./search-palette.tsx";
import { ThemeToggle } from "./theme-toggle.tsx";

const navClass = "flex min-h-control items-center rounded-control px-2 hover:bg-hairline";
const activeProps = { className: "font-medium text-text", "aria-current": "page" as const };

/** The sticky 56 px top bar (ADR-0016). Suggest and Admin arrive in later waves. */
export function SiteHeader() {
  // shortcut: no phone menu button or bottom sheet yet; items wrap under 768 px. Add with the mobile pass.
  return (
    <header className="sticky top-0 z-(--z-sticky) border-hairline border-b bg-page/95">
      <nav
        aria-label="Main"
        className="mx-auto flex min-h-14 max-w-page flex-wrap items-center gap-1 px-4 text-text-secondary"
      >
        <Link to="/" className="mr-3 flex items-center gap-1.5 font-semibold text-text">
          <span aria-hidden="true">◆</span> Threat Intel
        </Link>
        <Link
          to="/"
          activeOptions={{ exact: true, includeSearch: false }}
          className={navClass}
          activeProps={activeProps}
        >
          Latest
        </Link>
        <CategoriesMenu />
        <Link to="/following" className={navClass} activeProps={activeProps}>
          Following
        </Link>
        <Link to="/about" className={navClass} activeProps={activeProps}>
          About
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <SearchPalette />
          <ThemeToggle />
        </div>
      </nav>
    </header>
  );
}
