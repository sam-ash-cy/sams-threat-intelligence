import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  type FollowScope,
  scopeParams,
  useAdvisoryList,
  useProductList,
  useStats,
  useVendorList,
} from "../api/api-queries.ts";
import {
  exportFollowing,
  type FollowKind,
  importFollowing,
  unfollow,
  useFollowed,
} from "../following/following-store.ts";
import { Button, buttonClass } from "../ui/button.tsx";
import { countText } from "../ui/count-text.ts";
import { doAndToast } from "../ui/do-and-toast.ts";
import { downloadText } from "../ui/download-text.ts";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { FollowedList, useFollowedPage } from "../ui/followed-list.tsx";
import { DownloadIcon, FlagIcon, HeroArt, PlusIcon } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, ErrorState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { pageOf } from "../ui/pagination.tsx";
import { showToast } from "../ui/toast.tsx";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";

type HeroProps = Parameters<typeof PageHero>[0];

const route = getRouteApi("/following");

/** The top of the Following list's ranking: a short list above the feed. */
const topOfRankingParams = (products: readonly string[], vendors: readonly string[]) => {
  const params = scopeParams({ products, vendors });
  params.set("limit", "10");
  return params;
};

/** The hero's tiles for what is followed: only asked for once something is. */
function FollowedCounts({ followed, hero }: { followed: FollowScope; hero: HeroProps }) {
  const params = scopeParams(followed);
  params.set("exploited", "true");
  params.set("limit", "1");
  const exploited = useAdvisoryList(params).data?.total;
  const [before = 0, latest] = useStats(followed).data?.newAdvisories.slice(-2) ?? [];
  const stats: HeroStat[] = [
    ...followedTotals(followed),
    {
      label: "Exploited advisories",
      value: countText(exploited),
      detail: "affecting what you follow",
      tone: "red",
      link: { to: "/following", search: { exploited: true } },
    },
    {
      label: "New this week",
      value: countText(latest),
      detail: latest === undefined ? "advisories, last 7 days" : changeText(latest - before),
      link: { to: "/following", search: { published: "7d" } },
    },
  ];
  return <PageHero {...hero} stats={stats} />;
}

const followedTotals = (followed: FollowScope): HeroStat[] => [
  { label: "Products", value: countText(followed.products.length) },
  { label: "Vendors", value: countText(followed.vendors.length) },
];

/**
 * `/following`: the lists to manage, then Fix this first and the
 * Latest view for followed Products and every Product of a followed Vendor.
 */
export function FollowingPage() {
  usePageTitle(FIXED_PAGE_TITLES["/following"]);
  const { tab, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const followed = useFollowed();
  const slugs = followed.products;
  // Names only for the rows shown: the list can hold thousands.
  const shownSlugs = pageOf(slugs, useFollowedPage("products", slugs.length));
  const names = useProductList(shownSlugs);
  const vendors = useVendorList(followed.vendors);
  const nameOf = new Map(names.data?.items.map((p) => [p.slug, p.name]));
  const vendorNameOf = new Map(vendors.data?.items.map((v) => [v.slug, v.name]));
  // Only a slug we asked about and did not get back is known to have left the Catalog.
  const untracked = (slug: string) =>
    names.data !== undefined &&
    !names.isPlaceholderData &&
    shownSlugs.includes(slug) &&
    !nameOf.has(slug);
  const untrackedVendor = (slug: string) =>
    vendors.data !== undefined && !vendors.isPlaceholderData && !vendorNameOf.has(slug);
  const total = slugs.length + followed.vendors.length;
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const download = () => {
    downloadText("following.json", exportFollowing(), "application/json");
    showToast("Downloaded following.json.");
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text().catch(() => "");
    const problem = doAndToast(
      () => importFollowing(text),
      "Imported your Following list.",
      "Could not import that file.",
    );
    setMessage(problem ?? "Imported.");
  };
  const remove = (kind: FollowKind) => (slug: string) =>
    setMessage(doAndToast(() => unfollow(kind, slug), "Unfollowed.", "Could not unfollow."));

  const hero: HeroProps = {
    eyebrow: "Following",
    title: "Following",
    description: (
      <p>
        Your list is kept in this browser only, with no account. Export it to keep a copy or move it
        to another browser. Following a Vendor covers every Product it has, also ones added later.
      </p>
    ),
    actions: (
      <>
        <Link to="/products" className={buttonClass("primary", "large")}>
          <PlusIcon />
          Follow a product
        </Link>
        <Link
          to="/fix-first"
          search={{ scope: "following" }}
          className={buttonClass("on-dark", "large")}
        >
          <FlagIcon />
          Fix this first
        </Link>
        <Button variant="on-dark" size="large" onClick={() => fileInput.current?.click()}>
          Import
        </Button>
        <Button variant="on-dark" size="large" onClick={download}>
          <DownloadIcon />
          Export
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          aria-label="Following file to import"
          className="hidden"
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            // So picking the same file again imports it again.
            event.target.value = "";
          }}
        />
        {message && <p role="status">{message}</p>}
      </>
    ),
    art: <HeroArt glyph="star" />,
  };

  return (
    <>
      {total > 0 ? (
        <FollowedCounts followed={followed} hero={hero} />
      ) : (
        <PageHero {...hero} stats={followedTotals(followed)} />
      )}
      <div className="space-y-6">
        {[
          { what: "the Product names", query: names },
          { what: "the Vendor names", query: vendors },
        ].map(
          ({ what, query }) =>
            query.isError &&
            !query.data && (
              <ErrorState
                key={what}
                what={what}
                error={query.error}
                onRetry={() => query.refetch()}
              />
            ),
        )}
        {total > 0 && (
          <PageSection title="Fix this first">
            <FixFirstList
              params={topOfRankingParams(slugs, followed.vendors)}
              preview
              empty="Nothing you follow has an Advisory yet."
            />
            <Link to="/fix-first" search={{ scope: "following" }} className={linkClass("action")}>
              See the whole Fix this first list
            </Link>
          </PageSection>
        )}
        {followed.vendors.length > 0 && (
          <PageSection title={`Vendors (${followed.vendors.length})`}>
            <FollowedList
              kind="vendors"
              slugs={followed.vendors}
              nameOf={vendorNameOf}
              untracked={untrackedVendor}
              onUnfollow={remove("vendors")}
            />
          </PageSection>
        )}
        {slugs.length > 0 && (
          <PageSection title={`Products (${slugs.length})`}>
            <FollowedList
              kind="products"
              slugs={slugs}
              nameOf={nameOf}
              untracked={untracked}
              onUnfollow={remove("products")}
            />
          </PageSection>
        )}
        {total === 0 ? (
          <EmptyState>
            You are not following anything yet. Open a Product or Vendor and press Follow, or import
            a list.
          </EmptyState>
        ) : (
          <>
            {/* A followed Vendor means every Product it has, also ones added later (`vendor=`). */}
            <AdvisoryFeedView
              filters={filters}
              onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
              following={followed}
            />
          </>
        )}
      </div>
    </>
  );
}

const changeText = (change: number) =>
  change === 0
    ? "Same as the 7 days before"
    : `${change > 0 ? "+" : "−"}${Math.abs(change)} vs the 7 days before`;
