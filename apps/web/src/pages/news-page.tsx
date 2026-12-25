import { FIXED_PAGE_TITLES, PUBLISHER_KINDS, type PublisherKind } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { MAX_PRODUCTS_PER_REQUEST, scopeParams, useNewsPublishers } from "../api/api-queries.ts";
import {
  PUBLISHED_WINDOWS,
  type PublishedWindow,
  publishedSince,
  toggleInList,
  windowLabel,
} from "../filters/advisory-filters.ts";
import { useFollowed } from "../following/following-store.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { Checkbox, SegmentedControl } from "../ui/filter-panel.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SearchInput } from "../ui/search-input.tsx";
import { LongOptionList } from "../ui/show-more.tsx";

const route = getRouteApi("/news");

/** Who posted it, in plain words. */
const PUBLISHER_LABELS: Record<PublisherKind, string> = {
  official: "Official",
  vendor: "Vendors",
  project: "Projects",
  research: "Researchers",
  outlet: "News sites",
};

/** Typing waits this long before the list follows, so each key is not a request. */
const TYPING_PAUSE_MS = 300;

const WINDOW_OPTIONS = [
  { value: "any" as const, label: "Any", name: "Published any time" },
  ...(Object.keys(PUBLISHED_WINDOWS) as PublishedWindow[]).map((w) => ({
    value: w,
    label: w,
    name: `${w}, published in the ${windowLabel(w)}`,
  })),
];

/**
 * `/news`: every Bulletin, newest first, from official, vendor and other feeds,
 * with words, who posted it, when and Everything or Following as filters in the URL;
 * `?published=7d` keeps the last 7 days, as the This week page links.
 */
export function NewsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/news"]);
  const { q = "", publisher, published, scope } = route.useSearch();
  const navigate = route.useNavigate();
  const publishers = useNewsPublishers().data?.items ?? [];
  const picked = publisher ? publisher.split(",") : [];
  const followed = useFollowed();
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

  const following = scope === "following";
  const followsNothing = followed.products.length === 0 && followed.vendors.length === 0;
  // The bulletin API takes at most 200 product slugs, so a longer list would fail.
  const products = followed.products.slice(0, MAX_PRODUCTS_PER_REQUEST);
  const productsCut = following && followed.products.length > MAX_PRODUCTS_PER_REQUEST;
  const params = following
    ? scopeParams({ products, vendors: followed.vendors })
    : new URLSearchParams();
  if (published) params.set("publishedFrom", publishedSince(published).toISOString());
  if (q.trim()) params.set("q", q.trim());
  if (publisher) params.set("publisher", publisher);
  const filtered = q.trim() !== "" || publisher !== undefined || following;
  const anyFilter = filtered || published !== undefined;
  return (
    <>
      <PageHero
        eyebrow="News"
        title="Security news and releases."
        art={<HeroArt glyph="news" />}
        description={
          <p>
            Release notes and security posts from the feeds of tracked products, newest first. Each
            links to the original post.
          </p>
        }
      >
        <SearchInput
          aria-label="Search news titles"
          placeholder="Search news titles"
          value={typed}
          maxLength={200}
          onChange={(event) => setTyped(event.target.value)}
          className="w-full max-w-xl"
        />
      </PageHero>
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card as="aside" aria-label="News filters" className="space-y-5 self-start">
          <fieldset className="space-y-2">
            <legend className="mb-1 font-semibold">Show</legend>
            <SegmentedControl
              value={following ? "following" : "everything"}
              options={[
                { value: "everything", label: "Everything" },
                { value: "following", label: "Following" },
              ]}
              onChange={(next) =>
                navigate({
                  search: (s) => ({ ...s, scope: next === "following" ? next : undefined }),
                })
              }
            />
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="mb-1 font-semibold">Published</legend>
            <SegmentedControl
              value={published ?? "any"}
              options={WINDOW_OPTIONS}
              onChange={(next) =>
                navigate({
                  search: (s) => ({ ...s, published: next === "any" ? undefined : next }),
                })
              }
            />
          </fieldset>
          {/* Only kinds that have posted, so no choice shows an empty list. */}
          {publishers.length > 0 && (
            <fieldset className="space-y-1">
              <legend className="mb-1 font-semibold">Posted by</legend>
              <LongOptionList
                options={PUBLISHER_KINDS.filter(
                  (k) => publishers.includes(k) || picked.includes(k),
                )}
                nameOf={(kind) => PUBLISHER_LABELS[kind]}
                isSelected={(kind) => picked.includes(kind)}
                noun="publishers"
              >
                {(shown) => (
                  <div className="space-y-1">
                    {shown.map((kind) => (
                      <Checkbox
                        key={kind}
                        checked={picked.includes(kind)}
                        onChange={() =>
                          navigate({
                            // From the URL as it is now, so two quick clicks both count.
                            search: (s) => ({
                              ...s,
                              publisher: toggleInList(s.publisher?.split(",") ?? [], kind),
                            }),
                          })
                        }
                      >
                        {PUBLISHER_LABELS[kind]}
                      </Checkbox>
                    ))}
                  </div>
                )}
              </LongOptionList>
            </fieldset>
          )}
          {anyFilter && (
            <Button className="w-full" onClick={() => navigate({ search: {} })}>
              Reset filters
            </Button>
          )}
        </Card>
        <div className="min-w-0 space-y-3">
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
          {productsCut && (
            <p className="text-dense text-text-secondary">
              Across your vendors and the first {MAX_PRODUCTS_PER_REQUEST} products you follow.
            </p>
          )}
          {following && followsNothing ? (
            <p className="text-text-secondary">
              You follow nothing yet.{" "}
              <Link to="/products" className="text-accent underline underline-offset-2">
                Find products to follow
              </Link>
              .
            </p>
          ) : (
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
          )}
        </div>
      </div>
    </>
  );
}
