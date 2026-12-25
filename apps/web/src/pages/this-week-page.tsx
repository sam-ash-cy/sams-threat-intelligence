import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { useStats } from "../api/api-queries.ts";
import { advisoryListParams, publishedSince } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { buttonClass } from "../ui/button.tsx";
import { FlagIcon, FlameIcon, HeroArt } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { usePageTitle } from "../ui/page-title.ts";

/** Rows per list; each list links to its full one. */
const SHOWN = "5";

const fullList = "inline-flex min-h-target items-center text-accent hover:underline";

const short = (params: URLSearchParams) => {
  params.set("limit", SHOWN);
  return params;
};

const dayMonth = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The hero's tiles: the last of the 12 weeks `/api/stats` counts, each a link to its list. */
function useWeekStats(): HeroStat[] {
  const stats = useStats().data;
  const n = (weeks: number[] | undefined) => weeks?.at(-1)?.toLocaleString("en") ?? "–";
  return [
    {
      label: "New advisories",
      value: n(stats?.newAdvisories),
      link: { to: "/", search: { published: "7d" } },
    },
    {
      label: "New critical",
      value: n(stats?.critical),
      tone: "red",
      link: { to: "/", search: { severity: "critical", published: "7d" } },
    },
    {
      label: "Newly exploited",
      value: n(stats?.exploited),
      detail: "added to CISA KEV",
      tone: "red",
      link: { to: "/exploited", search: { added: "7d" } },
    },
    {
      label: "News items",
      value: n(stats?.bulletins),
      link: { to: "/news", search: { published: "7d" } },
    },
  ];
}

/**
 * `/this-week`: the home sentence's three counts as three short lists, the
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
        stats={useWeekStats()}
        art={<HeroArt glyph="calendar" />}
      />
      <div className="space-y-8">
        <PageSection title="Newly known to be exploited">
          <AdvisoryList
            params={short(advisoryListParams({ exploited: true, sort: "exploited", added: "7d" }))}
            empty="CISA added no advisory to its exploited list in the last 7 days."
            more={
              <Link to="/exploited" search={{ added: "7d" }} className={fullList}>
                See every advisory added to CISA KEV in the last 7 days
              </Link>
            }
          />
        </PageSection>
        <PageSection title="New critical advisories">
          <AdvisoryList
            params={short(advisoryListParams({ severity: "critical", published: "7d" }))}
            empty="No critical advisory was published in the last 7 days."
            more={
              <Link to="/" search={{ severity: "critical", published: "7d" }} className={fullList}>
                See every critical advisory from the last 7 days
              </Link>
            }
          />
        </PageSection>
        <PageSection title="Latest news">
          <BulletinList
            params={short(news)}
            empty="No news in the last 7 days."
            more={
              <Link to="/news" search={{ published: "7d" }} className={fullList}>
                See all news from the last 7 days
              </Link>
            }
          />
        </PageSection>
      </div>
    </>
  );
}
