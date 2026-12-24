import { FIXED_PAGE_TITLES, PUBLISHER_KINDS, type PublisherKind } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { publishedSince, windowLabel } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Chip } from "../ui/chip.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SearchInput } from "../ui/search-input.tsx";

const route = getRouteApi("/news");

/** Who posted it, in plain words (ADR-0042). */
const PUBLISHER_LABELS: Record<PublisherKind, string> = {
  official: "Official",
  vendor: "Vendors",
  project: "Projects",
  research: "Researchers",
  outlet: "News sites",
};

/** Typing waits this long before the list follows, so each key is not a request. */
const TYPING_PAUSE_MS = 300;

/**
 * `/news`: every Bulletin, newest first, from official, vendor and other feeds
 * (ADR-0068), with words and who posted it as filters in the URL; `?published=7d`
 * keeps the last 7 days, as the This week page links.
 */
export function NewsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/news"]);
  const { q = "", publisher, published } = route.useSearch();
  const navigate = route.useNavigate();
  const [typed, setTyped] = useState(q);
  // Only a URL change from elsewhere (Back, "Clear the filters") resets the box:
  // the trimmed q we wrote ourselves must not eat a space the reader just typed.
  useEffect(() => setTyped((t) => (t.trim() === q.trim() ? t : q)), [q]);
  useEffect(() => {
    if (typed.trim() === q.trim()) return;
    const timer = setTimeout(
      () => navigate({ search: (s) => ({ ...s, q: typed.trim() || undefined }), replace: true }),
      TYPING_PAUSE_MS,
    );
    return () => clearTimeout(timer);
  }, [typed, q, navigate]);

  const params = new URLSearchParams(
    published ? { publishedFrom: publishedSince(published).toISOString() } : {},
  );
  if (q.trim()) params.set("q", q.trim());
  if (publisher) params.set("publisher", publisher);
  const filtered = q.trim() !== "" || publisher !== undefined;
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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchInput
          aria-label="Search news titles"
          placeholder="Search news titles"
          value={typed}
          maxLength={200}
          onChange={(event) => setTyped(event.target.value)}
          className="w-full max-w-sm"
        />
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">Posted by</legend>
          {PUBLISHER_KINDS.map((kind) => (
            <Chip
              key={kind}
              pressed={publisher === kind}
              onClick={() =>
                navigate({
                  search: (s) => ({ ...s, publisher: publisher === kind ? undefined : kind }),
                })
              }
            >
              {PUBLISHER_LABELS[kind]}
            </Chip>
          ))}
        </fieldset>
      </div>
      <BulletinList
        params={params}
        empty={
          filtered ? (
            <>
              No news matches these filters.{" "}
              <button
                type="button"
                className="text-accent underline underline-offset-2"
                onClick={() => navigate({ search: {} })}
              >
                Clear the filters
              </button>
            </>
          ) : published ? (
            `No news in the ${windowLabel(published)}.`
          ) : (
            "No news yet. It arrives with the next feed Sync."
          )
        }
      />
    </div>
  );
}
