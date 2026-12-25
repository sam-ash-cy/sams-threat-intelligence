import { Rss } from "lucide-react";
import { buttonClass } from "./button.tsx";
import { RssIcon } from "./icons.tsx";

/**
 * "Feed": the page's Atom feed, for a feed reader. A plain link, not a route:
 * the server writes the feed (apps/server/src/feeds/create-feed-routes.ts).
 */
export function FeedLink({ href, what }: { href: string; what: string }) {
  return (
    <a
      href={href}
      type="application/atom+xml"
      className="inline-flex min-h-target items-center gap-1.5 rounded-control px-2 text-accent hover:bg-hairline"
    >
      <Rss size={16} aria-hidden="true" />
      Feed<span className="sr-only">: Atom feed of {what}</span>
    </a>
  );
}

/** The same link as a key action in the navy hero. */
export function HeroFeedLink({ href, what }: { href: string; what: string }) {
  return (
    <a href={href} type="application/atom+xml" className={buttonClass("on-dark", "large")}>
      <RssIcon />
      Feed<span className="sr-only">: Atom feed of {what}</span>
    </a>
  );
}
