import { Link } from "@tanstack/react-router";
import { NavigationDrawer } from "./navigation-drawer.tsx";
import { SiteNameAndLogo } from "./site-name-and-logo.tsx";
import { SiteSearchForm } from "./site-search-form.tsx";

// The current page is white on a raised tile, not marked by colour alone.
const barLink =
  "flex min-h-control items-center rounded-control px-3 font-medium text-on-navy-secondary hover:text-on-navy aria-[current]:bg-navy-control aria-[current]:text-on-navy";
const drawerLink =
  "flex min-h-control items-center rounded-control px-3 font-medium hover:bg-surface-sunken aria-[current]:bg-surface-sunken aria-[current]:font-semibold";
const activeProps = { "aria-current": "page" as const };

/**
 * The primary links, in the header bar and in the menu drawer. The order follows
 * the visitor's questions: what is new, what is exploited, is my product affected,
 * who makes it, what else is out there.
 */
function NavLinks({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const shared = { className, activeProps, ...(onNavigate && { onClick: onNavigate }) };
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
      <Link to="/categories" activeOptions={{ includeSearch: false }} {...shared}>
        Categories
      </Link>
      <Link to="/threat-profiles" activeOptions={{ includeSearch: false }} {...shared}>
        Threats
      </Link>
      <Link to="/news" activeOptions={{ includeSearch: false }} {...shared}>
        News
      </Link>
      <Link to="/following" activeOptions={{ includeSearch: false }} {...shared}>
        Following
      </Link>
    </>
  );
}

/**
 * The sticky 64 px navy bar: name, navigation, search. Under 1024 px the
 * navigation moves into the menu drawer, and under 768 px the search field too.
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-(--z-sticky) bg-navy px-4 text-on-navy lg:px-10">
      <div className="mx-auto flex min-h-16 max-w-page items-center gap-1">
        <Link
          to="/"
          className="mr-4 flex items-center gap-2.5 whitespace-nowrap font-bold text-[17px]"
        >
          <SiteNameAndLogo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
          <NavLinks className={barLink} />
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden w-60 md:block xl:w-72">
            <SiteSearchForm inHeader />
          </div>
          <NavigationDrawer
            links={(close) => <NavLinks className={drawerLink} onNavigate={close} />}
          />
        </div>
      </div>
    </header>
  );
}
