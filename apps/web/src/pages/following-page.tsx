import { getRouteApi, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useProductList } from "../api/api-queries.ts";
import {
  exportFollowing,
  importFollowing,
  unfollowProduct,
  useFollowedProductSlugs,
} from "../following/following-store.ts";
import { Button } from "../ui/button.tsx";
import { Chip } from "../ui/chip.tsx";
import { IconButton } from "../ui/icon-button.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, ErrorState } from "../ui/page-states.tsx";
import { AdvisoryFeedView } from "./advisory-feed-view.tsx";

const route = getRouteApi("/following");
/** The API takes at most 200 Products in one list request (ADR-0029). */
const MAX_PRODUCTS = 200;

/** `/following`: the Latest view for followed Products, and the list to manage (ADR-0015). */
export function FollowingPage() {
  const { tab, ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const slugs = useFollowedProductSlugs();
  const firstSlugs = slugs.slice(0, MAX_PRODUCTS);
  const names = useProductList(firstSlugs);
  const nameOf = new Map(names.data?.items.map((p) => [p.slug, p.name]));
  // Only a slug we asked about and did not get back is known to have left the Catalog.
  const untracked = (slug: string) =>
    names.data !== undefined && firstSlugs.includes(slug) && !nameOf.has(slug);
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

  return (
    <div className="space-y-6">
      <section aria-labelledby="following-heading" className="space-y-2">
        <PageHeader title="Following" titleId="following-heading">
          <p className="text-text-secondary">
            Kept only in this browser. Export it to keep a copy or move it to another browser.
          </p>
        </PageHeader>
        {names.isError && !names.data && (
          <ErrorState
            what="the Product names"
            error={names.error}
            onRetry={() => names.refetch()}
          />
        )}
        {slugs.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {slugs.map((slug) => (
              <li key={slug}>
                <Chip
                  className="bg-surface"
                  trailing={
                    <IconButton
                      label={`Unfollow ${slug}`}
                      onClick={() => {
                        try {
                          unfollowProduct(slug);
                        } catch (error) {
                          setMessage(
                            error instanceof Error ? error.message : "Could not unfollow.",
                          );
                        }
                      }}
                      className="size-target text-text-secondary"
                    >
                      ×
                    </IconButton>
                  }
                >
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
        {slugs.length > MAX_PRODUCTS && (
          <p role="status">Showing Advisories for the first {MAX_PRODUCTS} followed Products.</p>
        )}
      </section>
      {slugs.length === 0 ? (
        <EmptyState>
          You are not following any Products yet. Open a Product and press Follow, or import a list.
        </EmptyState>
      ) : (
        <AdvisoryFeedView
          filters={filters}
          tab={tab}
          onFiltersChange={(search) => navigate({ search: { ...search, tab } })}
          products={firstSlugs}
        />
      )}
    </div>
  );
}
