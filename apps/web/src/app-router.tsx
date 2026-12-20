import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
} from "@tanstack/react-router";
import { z } from "zod";
import { advisoryFiltersSchema } from "./filters/advisory-filters.ts";
import { AboutPage } from "./pages/about-page.tsx";
import { AdvisoryPage } from "./pages/advisory-page.tsx";
import { CategoriesPage } from "./pages/categories-page.tsx";
import { CategoryPage } from "./pages/category-page.tsx";
import { FollowingPage } from "./pages/following-page.tsx";
import { LatestPage } from "./pages/latest-page.tsx";
import { NotFoundPage } from "./pages/not-found-page.tsx";
import { ProductPage } from "./pages/product-page.tsx";
import { useJkRowKeys } from "./ui/move-through-rows.ts";
import { SiteFooter } from "./ui/site-footer.tsx";
import { SiteHeader } from "./ui/site-header.tsx";

/** Every page of the website (ADR-0016), with its filters typed and kept in the URL. */

function SiteLayout() {
  useJkRowKeys();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:p-2">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-screen-2xl px-4 py-6">
        <Outlet />
      </main>
      <SiteFooter />
    </>
  );
}

const rootRoute = createRootRoute({
  component: SiteLayout,
  notFoundComponent: () => <NotFoundPage />,
});

const tab = <T extends [string, ...string[]]>(values: T) =>
  z.object({ tab: z.enum(values).optional().catch(undefined) });

const routes = [
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    validateSearch: advisoryFiltersSchema,
    component: LatestPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/following",
    validateSearch: advisoryFiltersSchema,
    component: FollowingPage,
  }),
  createRoute({ getParentRoute: () => rootRoute, path: "/categories", component: CategoriesPage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/categories/$slug",
    validateSearch: advisoryFiltersSchema.extend(tab(["advisories", "bulletins"]).shape),
    component: CategoryPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/products/$slug",
    validateSearch: advisoryFiltersSchema.extend(
      tab(["advisories", "bulletins", "coverage"]).shape,
    ),
    component: ProductPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/advisories/$id",
    component: AdvisoryPage,
  }),
  createRoute({ getParentRoute: () => rootRoute, path: "/about", component: AboutPage }),
];

export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree: rootRoute.addChildren(routes),
    scrollRestoration: true,
    ...(history ? { history } : {}),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
