import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { advisoryListParams, publishedSince } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { usePageTitle } from "../ui/page-title.ts";

/** Rows per list; each list links to its full one. */
const SHOWN = "5";

const fullList = "inline-flex min-h-target items-center text-accent hover:underline";

const short = (params: URLSearchParams) => {
  params.set("limit", SHOWN);
  return params;
};

/**
 * `/this-week`: the home sentence's three counts as three short lists, the
 * same sets the counts count, each linking to its full list.
 */
export function ThisWeekPage() {
  usePageTitle(FIXED_PAGE_TITLES["/this-week"]);
  const news = new URLSearchParams({ publishedFrom: publishedSince("7d").toISOString() });
  return (
    <div className="space-y-8">
      <PageHeader title="This week">
        <p className="max-w-prose text-text-secondary">
          The last 7 days: advisories newly known to be exploited, new critical ones, and the latest
          news from product feeds.
        </p>
      </PageHeader>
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
  );
}
