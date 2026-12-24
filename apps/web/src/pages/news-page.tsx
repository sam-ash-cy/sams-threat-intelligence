import { FIXED_PAGE_TITLES } from "@sti/core";
import { BulletinList } from "../ui/advisory-list.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const NEWEST = new URLSearchParams();

/** `/news`: every Bulletin, newest first, from official, vendor and other feeds (ADR-0068). */
export function NewsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/news"]);
  return (
    <div className="space-y-4">
      <PageHeader title="News">
        <p className="text-text-secondary">
          Release notes and security posts from the feeds of tracked products, newest first. Each
          links to the original post.
        </p>
      </PageHeader>
      <BulletinList params={NEWEST} empty="No news yet. It arrives with the next feed Sync." />
    </div>
  );
}
