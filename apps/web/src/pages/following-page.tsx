import { getRouteApi, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useProductList, useVendorList } from "../api/api-queries.ts";
import {
  exportFollowing,
  type FollowKind,
  importFollowing,
  unfollow,
  useFollowed,
} from "../following/following-store.ts";
import { Button } from "../ui/button.tsx";
import { Chip } from "../ui/chip.tsx";
import { IconButton } from "../ui/icon-button.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, ErrorState, SkeletonRows } from "../ui/page-states.tsx";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";

const route = getRouteApi("/following");
/** The API takes at most 200 Products in one list request (ADR-0029). */
const MAX_PRODUCTS = 200;

/**
 * `/following`: the Latest view for followed Products and every Product of a
 * followed Vendor (ADR-0060), and the lists to manage (ADR-0015).
 */
export function FollowingPage() {
  const filters = route.useSearch();
  const navigate = route.useNavigate();
  const followed = useFollowed();
  const slugs = followed.products;
  const firstSlugs = slugs.slice(0, MAX_PRODUCTS);
  const names = useProductList(firstSlugs);
  const vendors = useVendorList(followed.vendors);
  const nameOf = new Map(names.data?.items.map((p) => [p.slug, p.name]));
  const vendorNameOf = new Map(vendors.data?.items.map((v) => [v.slug, v.name]));
  // Only a slug we asked about and did not get back is known to have left the Catalog.
  const untracked = (slug: string) =>
    names.data !== undefined && firstSlugs.includes(slug) && !nameOf.has(slug);
  const untrackedVendor = (slug: string) => vendors.data !== undefined && !vendorNameOf.has(slug);
  // A followed Vendor means its Products as they are now, so ones added later count too.
  const allSlugs = [
    ...new Set([...slugs, ...(vendors.data?.items.flatMap((v) => v.productSlugs) ?? [])]),
  ];
  const watched = allSlugs.slice(0, MAX_PRODUCTS);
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

  const unfollowButton = (kind: FollowKind, slug: string) => (
    <IconButton
      label={`Unfollow ${slug}`}
      onClick={() => {
        try {
          unfollow(kind, slug);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Could not unfollow.");
        }
      }}
      className="size-target text-text-secondary"
    >
      ×
    </IconButton>
  );

  return (
    <div className="space-y-6">
      <section aria-labelledby="following-heading" className="space-y-2">
        <PageHeader title="Following" titleId="following-heading">
          <p className="text-text-secondary">
            Kept only in this browser. Export it to keep a copy or move it to another browser.
          </p>
        </PageHeader>
        {followed.vendors.length > 0 && (
          <ul aria-label="Followed Vendors" className="flex flex-wrap gap-2">
            {followed.vendors.map((slug) => (
              <li key={slug}>
                <Chip className="bg-surface" trailing={unfollowButton("vendors", slug)}>
                  {untrackedVendor(slug) ? (
                    <span className="text-text-secondary text-xs">
                      <span className="font-mono">{slug}</span> (no longer tracked)
                    </span>
                  ) : (
                    <Link
                      to="/vendors/$slug"
                      params={{ slug }}
                      className={vendorNameOf.has(slug) ? "text-xs" : "font-mono text-xs"}
                    >
                      {vendorNameOf.get(slug) ?? slug} (Vendor)
                    </Link>
                  )}
                </Chip>
              </li>
            ))}
          </ul>
        )}
        {slugs.length > 0 && (
          <ul aria-label="Followed Products" className="flex flex-wrap gap-2">
            {slugs.map((slug) => (
              <li key={slug}>
                <Chip className="bg-surface" trailing={unfollowButton("products", slug)}>
                  {untracked(slug) ? (
                    <span className="text-text-secondary text-xs">
                      <span className="font-mono">{slug}</span> (no longer tracked)
                    </span>
                  ) : (
                    <Link
                      to="/products/$slug"
                      params={{ slug }}
                      className={nameOf.has(slug) ? "text-xs" : "font-mono text-xs"}
                    >
                      {nameOf.get(slug) ?? slug}
                    </Link>
                  )}
                </Chip>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Button onClick={download}>Export</Button>
          <Button onClick={() => fileInput.current?.click()}>Import</Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            aria-label="Following file to import"
            className="hidden"
            onChange={(event) => void upload(event.target.files?.[0])}
          />
        </div>
        {message && <p role="status">{message}</p>}
        {allSlugs.length > MAX_PRODUCTS && (
          <p role="status">Showing Advisories for the first {MAX_PRODUCTS} followed Products.</p>
        )}
      </section>
      {total === 0 ? (
        <EmptyState>
          You are not following anything yet. Open a Product or Vendor and press Follow, or import a
          list.
        </EmptyState>
      ) : followed.vendors.length > 0 && vendors.isPending ? (
        <SkeletonRows count={4} />
      ) : vendors.isError ? (
        <ErrorState
          what="the Vendors you follow"
          error={vendors.error}
          onRetry={() => vendors.refetch()}
        />
      ) : watched.length === 0 ? (
        <EmptyState>The Vendors you follow have no Products in the Catalog yet.</EmptyState>
      ) : (
        <AdvisoryFeedView
          filters={filters}
          onFiltersChange={(search) => navigate({ search })}
          products={watched}
        />
      )}
    </div>
  );
}
