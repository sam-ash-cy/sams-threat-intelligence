import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  MAX_PRODUCTS_PER_REQUEST,
  scopeParams,
  useProductList,
  useVendorList,
} from "../api/api-queries.ts";
import {
  exportFollowing,
  type FollowKind,
  importFollowing,
  unfollow,
  useFollowed,
} from "../following/following-store.ts";
import { Button } from "../ui/button.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { FollowedList } from "../ui/followed-list.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, ErrorState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";

const route = getRouteApi("/following");

/** The top of the Following list's ranking: a short list above the feed (ADR-0047). */
const fixFirstParams = (products: readonly string[], vendors: readonly string[]) => {
  const params = scopeParams({ products, vendors });
  params.set("limit", "10");
  return params;
};

/**
 * `/following`: the lists to manage (ADR-0015), then Fix this first (ADR-0047) and the
 * Latest view for followed Products and every Product of a followed Vendor (ADR-0059, ADR-0060).
 */
export function FollowingPage() {
  usePageTitle(FIXED_PAGE_TITLES["/following"]);
  const { tab, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const followed = useFollowed();
  const slugs = followed.products;
  const firstSlugs = slugs.slice(0, MAX_PRODUCTS_PER_REQUEST);
  const names = useProductList(firstSlugs);
  const vendors = useVendorList(followed.vendors);
  const nameOf = new Map(names.data?.items.map((p) => [p.slug, p.name]));
  const vendorNameOf = new Map(vendors.data?.items.map((v) => [v.slug, v.name]));
  // Only a slug we asked about and did not get back is known to have left the Catalog.
  const untracked = (slug: string) =>
    names.data !== undefined &&
    !names.isPlaceholderData &&
    firstSlugs.includes(slug) &&
    !nameOf.has(slug);
  const untrackedVendor = (slug: string) =>
    vendors.data !== undefined && !vendors.isPlaceholderData && !vendorNameOf.has(slug);
  const total = slugs.length + followed.vendors.length;
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportFollowing()], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: "following.json",
    });
    link.click();
    URL.revokeObjectURL(url);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      importFollowing(await file.text());
      setMessage("Imported.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import that file.");
    }
  };

  const remove = (kind: FollowKind) => (slug: string) => {
    try {
      unfollow(kind, slug);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not unfollow.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Following">
        <p className="text-text-secondary">
          Your list is kept in this browser only, with no account. Export it to keep a copy or move
          it to another browser. Following a Vendor covers every Product it has, also ones added
          later.
        </p>
        {/* Under the text, not beside it: beside it, the text is squeezed on phones. */}
        <div className="flex gap-2">
          <Button onClick={download}>Export</Button>
          <Button onClick={() => fileInput.current?.click()}>Import</Button>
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
        </div>
        {message && <p role="status">{message}</p>}
      </PageHeader>
      {names.isError && !names.data && (
        <ErrorState what="the Product names" error={names.error} onRetry={() => names.refetch()} />
      )}
      {vendors.isError && !vendors.data && (
        <ErrorState
          what="the Vendor names"
          error={vendors.error}
          onRetry={() => vendors.refetch()}
        />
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
      {slugs.length > MAX_PRODUCTS_PER_REQUEST && (
        <p role="status">
          Showing Advisories for the first {MAX_PRODUCTS_PER_REQUEST} followed Products.
        </p>
      )}
      {total === 0 ? (
        <EmptyState>
          You are not following anything yet. Open a Product or Vendor and press Follow, or import a
          list.
        </EmptyState>
      ) : (
        <>
          <PageSection title="Fix this first">
            <FixFirstList
              params={fixFirstParams(firstSlugs, followed.vendors)}
              empty="Nothing you follow has an Advisory yet."
            />
          </PageSection>
          {/* A followed Vendor means every Product it has, also ones added later (`vendor=`, ADR-0060). */}
          <AdvisoryFeedView
            filters={filters}
            tab={tab}
            onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
            following={{ products: firstSlugs, vendors: followed.vendors }}
          />
        </>
      )}
    </div>
  );
}
