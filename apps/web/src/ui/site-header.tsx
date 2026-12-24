import { Link } from "@tanstack/react-router";
import { CategoriesMenu } from "./categories-menu.tsx";
import { NavigationDrawer } from "./navigation-drawer.tsx";
import { SearchPalette } from "./search-palette.tsx";
import { ThemeToggle } from "./theme-toggle.tsx";

// The current page is underlined too, so it is not marked by colour or weight alone.
const navClass =
  "flex min-h-control items-center rounded-control px-2 hover:bg-hairline aria-[current]:font-medium aria-[current]:text-text aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-8";
const activeProps = { "aria-current": "page" as const };

/**
 * The primary links, in the header bar and in the menu drawer. The order follows
 * the visitor's questions: what is new, is my product affected, who makes it,
 * what else is out there (ADR-0068). docs/ui-design.md keeps the slots planned
 * for Exploited and This week.
 */
function NavLinks({
  onNavigate,
  withCategories,
}: {
  onNavigate?: () => void;
  withCategories?: boolean;
}) {
  const shared = { className: navClass, activeProps, ...(onNavigate && { onClick: onNavigate }) };
  return (
    <>
      <Link to="/" activeOptions={{ exact: true, includeSearch: false }} {...shared}>
        Advisories
      </Link>
      <Link to="/exploited" activeOptions={{ includeSearch: false }} {...shared}>
        Exploited
      </Link>
      <Link to="/products" activeOptions={{ includeSearch: false }} {...shared}>
        Products
      </Link>
      <Link to="/vendors" activeOptions={{ includeSearch: false }} {...shared}>
        Vendors
      </Link>
      {/* In the bar from 1280 px; below, in the Categories menu. Always in the drawer. */}
      <Link
        to="/ecosystems"
        {...shared}
        className={withCategories ? `${navClass} hidden xl:flex` : navClass}
      >
        Ecosystems
      </Link>
      {withCategories && <CategoriesMenu className={navClass} />}
      <Link to="/news" {...shared}>
        News
      </Link>
      <Link to="/following" activeOptions={{ includeSearch: false }} {...shared}>
        Following
      </Link>
      <Link to="/about" {...shared}>
        About
      </Link>
    </>
  );
}

/**
 * The sticky 56 px top bar (ADR-0016): name, navigation, search, theme. Under
 * 1024 px the navigation moves into the menu drawer (ADR-0057, ADR-0068).
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-(--z-sticky) border-hairline border-b bg-page/95">
      <div className="mx-auto flex min-h-14 max-w-page items-center gap-1 px-4 text-text-secondary">
        <Link to="/" className="mr-3 whitespace-nowrap font-semibold text-text">
          Threat Intel
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <NavLinks withCategories />
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <SearchPalette />
          <ThemeToggle />
          <NavigationDrawer links={(close) => <NavLinks onNavigate={close} />} />
        </div>
      </div>
    </header>
  );
}
