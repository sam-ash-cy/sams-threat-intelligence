import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { advisoryListParams, publishedSince } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { buttonClass } from "../ui/button.tsx";
import { FlagIcon, FlameIcon, HeroArt } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { LAST_7_DAYS, useWeekTiles } from "../ui/week-counts.ts";

/** Rows per page of each list; each list also links to its full one. */
const SHOWN = "10";

const fullList = linkClass("listed");

const short = (params: URLSearchParams) => {
  params.set("limit", SHOWN);
  return params;
};

const dayMonth = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * `/this-week`: the home sentence's three counts as three paged lists, the
 * same sets the counts count, each linking to its full list.
 */
export function ThisWeekPage() {
  usePageTitle(FIXED_PAGE_TITLES["/this-week"]);
  const since = publishedSince("7d");
  const news = new URLSearchParams({ publishedFrom: since.toISOString() });
  return (
    <>
      <PageHero
        eyebrow={
          <>
            <span>This week</span>
            <span>
              {dayMonth(since)} to {dayMonth(new Date())}
            </span>
          </>
        }
        title="This week"
        description={
          <p>
            The last 7 days: advisories newly known to be exploited, new critical ones, and the
            latest news from product feeds.
          </p>
        }
        actions={
          <>
            <Link to="/fix-first" className={buttonClass("primary", "large")}>
              <FlagIcon />
              Fix this first
            </Link>
            <Link to="/exploited" className={buttonClass("on-dark", "large")}>
              <FlameIcon />
              Every exploited advisory
            </Link>
          </>
        }
        stats={Object.values(useWeekTiles())}
        art={<HeroArt glyph="calendar" />}
      />
      <div className="space-y-8">
        <PageSection title="Newly known to be exploited">
          <AdvisoryList
            params={short(advisoryListParams({ exploited: true, sort: "exploited", added: "7d" }))}
            empty="CISA added no advisory to its exploited list in the last 7 days."
            pageField="exploitedPage"
          />
          <Link {...LAST_7_DAYS.exploited} className={fullList}>
            See every advisory added to CISA KEV in the last 7 days
          </Link>
        </PageSection>
        <PageSection title="New critical advisories">
          <AdvisoryList
            params={short(advisoryListParams({ severity: "critical", published: "7d" }))}
            empty="No critical advisory was published in the last 7 days."
            pageField="criticalPage"
          />
          <Link {...LAST_7_DAYS.critical} className={fullList}>
            See every critical advisory from the last 7 days
          </Link>
        </PageSection>
        <PageSection title="Latest news">
          <BulletinList
            params={short(news)}
            empty="No news in the last 7 days."
            pageField="newsPage"
          />
          <Link {...LAST_7_DAYS.news} className={fullList}>
            See all news from the last 7 days
          </Link>
        </PageSection>
      </div>
    </>
  );
}
