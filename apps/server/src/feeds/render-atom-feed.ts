import type { AdvisorySummary } from "@sti/core";

/** One Atom feed (RFC 4287): its own address, the page it mirrors, and its Advisories. */
export interface AtomFeed {
  readonly title: string;
  /** The feed's own absolute URL: its `<id>` and `rel="self"`. */
  readonly selfUrl: string;
  /** The page it mirrors, absolute. */
  readonly pageUrl: string;
  readonly siteUrl: string;
  /** The feed's author: the site. */
  readonly siteName: string;
  readonly advisories: readonly AdvisorySummary[];
  /** Which date an entry is "updated" by: when KEV added it, or when it was published. */
  readonly datedBy: "exploitedAt" | "publishedAt";
  /** When there are no entries: the feed's `<updated>`. */
  readonly now: Date;
}

// XML 1.0 forbids these characters even escaped; Source text may carry them.
// biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point.
const NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/** Text for an XML text node or a quoted attribute, so no Source text can add markup. */
export function escapeXml(text: string): string {
  return text
    .replace(NOT_XML, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const SEVERITY_WORD = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  unscored: "Not scored",
} as const;

/** The entry's one-paragraph summary, in the site's plain words. */
function summaryOf(a: AdvisorySummary): string {
  const parts = [
    a.cvssScore === null
      ? SEVERITY_WORD[a.severity]
      : `${SEVERITY_WORD[a.severity]} ${a.cvssScore}`,
  ];
  if (a.exploitedAt !== null) {
    parts.push(`Known to be exploited since ${a.exploitedAt.toISOString().slice(0, 10)}`);
  }
  if (a.products.length > 0) parts.push(`Affects ${a.products.map((p) => p.name).join(", ")}`);
  return `${parts.join(". ")}.`;
}

/** The whole Atom document; every value is escaped. */
export function renderAtomFeed(feed: AtomFeed): string {
  const dateOf = (a: AdvisorySummary) => a[feed.datedBy] ?? a.publishedAt ?? new Date(0);
  const newest = feed.advisories.map(dateOf).sort((x, y) => y.getTime() - x.getTime())[0];
  const entries = feed.advisories.map((a) => {
    const url = escapeXml(`${feed.siteUrl}/advisories/${encodeURIComponent(a.id)}`);
    const title = a.title === a.id ? a.id : `${a.id}: ${a.title}`;
    return `  <entry>
    <id>${url}</id>
    <title type="text">${escapeXml(title)}</title>
    <link rel="alternate" type="text/html" href="${url}"/>
    <updated>${dateOf(a).toISOString()}</updated>${
      a.publishedAt === null ? "" : `\n    <published>${a.publishedAt.toISOString()}</published>`
    }
    <summary type="text">${escapeXml(summaryOf(a))}</summary>
  </entry>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escapeXml(feed.selfUrl)}</id>
  <title type="text">${escapeXml(feed.title)}</title>
  <updated>${(newest ?? feed.now).toISOString()}</updated>
  <link rel="self" type="application/atom+xml" href="${escapeXml(feed.selfUrl)}"/>
  <link rel="alternate" type="text/html" href="${escapeXml(feed.pageUrl)}"/>
  <author><name>${escapeXml(feed.siteName)}</name><uri>${escapeXml(feed.siteUrl)}/</uri></author>
${entries.join("\n")}
</feed>
`;
}
