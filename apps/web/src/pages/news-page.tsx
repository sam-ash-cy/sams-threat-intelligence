import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { publishedSince, windowLabel } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const route = getRouteApi("/news");

/**
 * `/news`: every Bulletin, newest first, from official, vendor and other feeds
 * (ADR-0068); `?published=7d` keeps the last 7 days, as the This week page links.
 */
export function NewsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/news"]);
  const { published } = route.useSearch();
  const params = new URLSearchParams(
    published ? { publishedFrom: publishedSince(published).toISOString() } : {},
  );
  return (
    <div className="space-y-4">
      <PageHeader title="News">
        <p className="text-text-secondary">
          Release notes and security posts from the feeds of tracked products, newest first. Each
          links to the original post.
        </p>
      </PageHeader>
      {published && (
        <p className="flex flex-wrap items-center gap-x-3 text-dense">
          <span>Published in the {windowLabel(published)}.</span>
          <Link
            to="/news"
            className="inline-flex min-h-target items-center text-accent hover:underline"
          >
            Show all news
          </Link>
        </p>
      )}
      <BulletinList
        params={params}
        empty={
          published
            ? `No news in the ${windowLabel(published)}.`
            : "No news yet. It arrives with the next feed sync."
        }
      />
    </div>
  );
}
