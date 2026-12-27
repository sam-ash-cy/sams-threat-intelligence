import { FIXED_PAGE_TITLES, PUBLISHER_KINDS, type PublisherKind } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { scopeParams, useNewsPublishers } from "../api/api-queries.ts";
import {
  PUBLISHED_OPTIONS,
  publishedSince,
  toggleInList,
  windowLabel,
} from "../filters/advisory-filters.ts";
import { followsAnything, useFollowed } from "../following/following-store.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { Checkbox, ChoiceGroup } from "../ui/choice-group.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { LinkButton } from "../ui/link-button.tsx";
import { linkClass } from "../ui/link-class.ts";
import { ListSearchBox } from "../ui/list-search-box.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { LongOptionList } from "../ui/show-more.tsx";
import { UrlChoice } from "../ui/url-choice.tsx";

const route = getRouteApi("/news");

/** Who posted it, in plain words. */
const PUBLISHER_LABELS: Record<PublisherKind, string> = {
  official: "Official",
  vendor: "Vendors",
  project: "Projects",
  research: "Researchers",
  outlet: "News sites",
};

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

  const following = scope === "following";
  const params = following ? scopeParams(followed) : new URLSearchParams();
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
        <ListSearchBox asksServer label="Search news titles" className="w-full max-w-xl" />
      </PageHero>
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card as="aside" aria-label="News filters" className="space-y-5 self-start">
          <UrlChoice
            name="Show"
            field="scope"
            value={scope}
            none="everything"
            options={[
              { value: "everything", label: "Everything" },
              { value: "following", label: "Following" },
            ]}
          />
          <UrlChoice
            name="Published"
            field="published"
            value={published}
            none="any"
            options={PUBLISHED_OPTIONS}
          />
          {/* Only kinds that have posted, so no choice shows an empty list. */}
          {publishers.length > 0 && (
            <ChoiceGroup name="Posted by">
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
                              page: undefined,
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
            </ChoiceGroup>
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
              <Link to="/news" className={linkClass("listed")}>
                Show all news
              </Link>
            </p>
          )}
          {following && !followsAnything(followed) ? (
            <p className="text-text-secondary">
              You follow nothing yet.{" "}
              <Link to="/products" className={linkClass()}>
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
                    <LinkButton onClick={() => navigate({ search: {} })}>
                      Clear the filters
                    </LinkButton>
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
