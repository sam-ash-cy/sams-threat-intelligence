import { PUBLISHER_KINDS, slugSchema, THREAT_PROFILE_KINDS } from "@sti/core";
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  type RouterHistory,
  redirect,
} from "@tanstack/react-router";
import { z } from "zod";
import { advisoryFiltersSchema } from "./filters/advisory-filters.ts";
import { NotFoundPage } from "./pages/not-found-page.tsx";
import { FreshnessBanner } from "./ui/freshness-banner.tsx";
import { useJkRowKeys } from "./ui/move-through-rows.ts";
import { PageContainer } from "./ui/page-container.tsx";
import { ErrorState, SkeletonPage } from "./ui/page-states.tsx";
import { startListsAgainOnChange } from "./ui/pagination.tsx";
import { SiteFooter } from "./ui/site-footer.tsx";
import { SiteHeader } from "./ui/site-header.tsx";
import { ToastStack } from "./ui/toast.tsx";

/** Every page of the website, with its filters typed and kept in the URL. */
// Each page's code loads only when it is first visited, so the first download stays small.

function SiteLayout() {
  useJkRowKeys();
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-(--z-dialog) focus:rounded-control focus:bg-surface focus:px-3 focus:py-2 focus:text-accent"
      >
        Skip to content
      </a>
      <SiteHeader />
      <FreshnessBanner />
      <PageContainer>
        <Outlet />
      </PageContainer>
      <SiteFooter />
      <ToastStack />
    </>
  );
}

const rootRoute = createRootRoute({
  component: SiteLayout,
  search: { middlewares: [startListsAgainOnChange] },
  notFoundComponent: () => <NotFoundPage />,
});

/** `/products` and `/vendors`: the name filter, first letter, exploited only and order. */
const directorySearch = z.object({
  q: z.string().max(200).optional().catch(undefined),
  letter: z
    .string()
    .regex(/^[A-Z#]$/)
    .optional()
    .catch(undefined),
  exploited: z.boolean().optional().catch(undefined),
  order: z.literal("advisories").optional().catch(undefined),
});

const tab = <T extends [string, ...string[]]>(values: T) =>
  z.object({ tab: z.enum(values).optional().catch(undefined) });

/** `/admin` and its pages share the sign-in, header and tabs (pages/admin-page.tsx). */
const routes = [
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    validateSearch: advisoryFiltersSchema.extend(tab(["advisories", "bulletins"]).shape),
    component: lazyRouteComponent(() => import("./pages/latest-page.tsx"), "LatestPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/following",
    validateSearch: advisoryFiltersSchema.extend(tab(["advisories", "bulletins"]).shape),
    component: lazyRouteComponent(() => import("./pages/following-page.tsx"), "FollowingPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/categories",
    validateSearch: z.object({ q: z.string().max(200).optional().catch(undefined) }),
    component: lazyRouteComponent(() => import("./pages/categories-page.tsx"), "CategoriesPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/categories/$slug",
    validateSearch: advisoryFiltersSchema.extend(
      tab(["advisories", "fix-first", "bulletins"]).shape,
    ),
    component: lazyRouteComponent(() => import("./pages/category-page.tsx"), "CategoryPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/products",
    validateSearch: directorySearch,
    component: lazyRouteComponent(() => import("./pages/products-page.tsx"), "ProductsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/vendors",
    validateSearch: directorySearch,
    component: lazyRouteComponent(() => import("./pages/vendors-page.tsx"), "VendorsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/news",
    validateSearch: advisoryFiltersSchema.pick({ published: true }).extend({
      q: z.string().max(200).optional().catch(undefined),
      // One or more kinds, comma-separated; any unknown kind drops the whole filter.
      publisher: z
        .string()
        .refine((v) =>
          v.split(",").every((k) => (PUBLISHER_KINDS as readonly string[]).includes(k)),
        )
        .optional()
        .catch(undefined),
      scope: z.literal("following").optional().catch(undefined),
    }),
    component: lazyRouteComponent(() => import("./pages/news-page.tsx"), "NewsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/products/$slug",
    validateSearch: advisoryFiltersSchema.extend(
      tab(["advisories", "fixes", "bulletins", "coverage"]).shape,
    ),
    component: lazyRouteComponent(() => import("./pages/product-page.tsx"), "ProductPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/vendors/$slug",
    validateSearch: advisoryFiltersSchema.extend(
      tab(["advisories", "fix-first", "bulletins", "coverage"]).shape,
    ),
    component: lazyRouteComponent(() => import("./pages/vendor-page.tsx"), "VendorPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/exploited",
    validateSearch: advisoryFiltersSchema.omit({ exploited: true }),
    component: lazyRouteComponent(() => import("./pages/exploited-page.tsx"), "ExploitedPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/this-week",
    component: lazyRouteComponent(() => import("./pages/this-week-page.tsx"), "ThisWeekPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/fix-first",
    validateSearch: advisoryFiltersSchema
      .pick({ severity: true, exploited: true, published: true })
      .extend({
        scope: z.enum(["following", "everything"]).optional().catch(undefined),
        product: slugSchema.optional().catch(undefined),
        vendor: slugSchema.optional().catch(undefined),
        category: slugSchema.optional().catch(undefined),
      }),
    component: lazyRouteComponent(() => import("./pages/fix-first-page.tsx"), "FixFirstPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/advisories/$id",
    component: lazyRouteComponent(() => import("./pages/advisory-page.tsx"), "AdvisoryPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/threat-profiles",
    validateSearch: z.object({
      kind: z.enum(THREAT_PROFILE_KINDS).optional().catch(undefined),
      source: z.string().max(100).optional().catch(undefined),
      q: z.string().max(200).optional().catch(undefined),
    }),
    component: lazyRouteComponent(
      () => import("./pages/threat-profiles-page.tsx"),
      "ThreatProfilesPage",
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/threat-profiles/$sourceId/$externalId",
    component: lazyRouteComponent(
      () => import("./pages/threat-profile-page.tsx"),
      "ThreatProfilePage",
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/search",
    validateSearch: z.object({ q: z.string().trim().max(200).optional().catch(undefined) }),
    component: lazyRouteComponent(() => import("./pages/search-page.tsx"), "SearchPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/about",
    component: lazyRouteComponent(() => import("./pages/about-page.tsx"), "AboutPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/privacy",
    component: lazyRouteComponent(() => import("./pages/privacy-page.tsx"), "PrivacyPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/terms",
    component: lazyRouteComponent(() => import("./pages/terms-page.tsx"), "TermsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/ecosystems",
    validateSearch: z.object({ q: z.string().max(200).optional().catch(undefined) }),
    component: lazyRouteComponent(() => import("./pages/ecosystems-page.tsx"), "EcosystemsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/ecosystems/$name",
    validateSearch: advisoryFiltersSchema.extend(tab(["packages", "advisories"]).shape).extend({
      package: z.string().trim().min(1).max(300).optional().catch(undefined),
    }),
    component: lazyRouteComponent(() => import("./pages/ecosystem-page.tsx"), "EcosystemPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/status",
    validateSearch: z.object({
      q: z.string().max(200).optional().catch(undefined),
      show: z.literal("problems").optional().catch(undefined),
    }),
    component: lazyRouteComponent(() => import("./pages/status-page.tsx"), "StatusPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/suggest",
    component: lazyRouteComponent(() => import("./pages/suggest-page.tsx"), "SuggestPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminAttentionPage"),
  }),
  // The old Review page's main queue moved to its own tab.
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/review",
    beforeLoad: () => {
      throw redirect({ to: "/admin/matches", replace: true });
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/suggestions",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminSuggestionsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/catalog",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminCatalogPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/matches",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminMatchesPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/conflicts",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminConflictsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/labels",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminLabelsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/threats",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminThreatsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/sources",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminSourcesPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/settings",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminSettingsPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/audit",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminAuditPage"),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/sign-ins",
    component: lazyRouteComponent(() => import("./pages/admin-page.tsx"), "AdminSignInsPage"),
  }),
];

export function createAppRouter(history?: RouterHistory) {
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    scrollRestoration: true,
    // Pointing at a link loads the next page's code file. No route has a loader, so it
    // never asks the API, whose requests are limited per IP.
    defaultPreload: "intent",
    // A page's code still loading, or failing to load or render: never a blank screen.
    defaultPendingComponent: () => <SkeletonPage />,
    defaultErrorComponent: () => (
      <ErrorState what="this page" onRetry={() => window.location.reload()} />
    ),
    ...(history ? { history } : {}),
  });
  // A filter, sort or tab changes only the search, so the page must not jump to the top;
  // a new page still starts at the top. A caller's own resetScroll wins.
  const commit = router.commitLocation;
  router.commitLocation = (next) =>
    commit({
      ...next,
      resetScroll: next.resetScroll ?? next.pathname !== router.latestLocation.pathname,
    });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
