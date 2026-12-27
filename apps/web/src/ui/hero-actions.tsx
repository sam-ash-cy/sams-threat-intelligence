import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { buttonClass } from "./button.tsx";
import { countText } from "./count-text.ts";
import { isWebUrl, OpensInNewTab, OUTSIDE_LINK } from "./external-link.tsx";
import { ExternalIcon, FlameIcon, PlusIcon, RssIcon } from "./icons.tsx";
import type { HeroStat } from "./page-hero.tsx";
import type { RouteLink } from "./route-link.ts";

/** A link out of the site as a key action in the navy hero; nothing when it is not a web address. */
export function HeroExternalLink({
  href,
  children,
}: {
  href: string | null | undefined;
  children: ReactNode;
}) {
  if (!href || !isWebUrl(href)) return null;
  return (
    <a href={href} {...OUTSIDE_LINK} className={buttonClass("on-dark", "large")}>
      {children}
      <ExternalIcon />
      <OpensInNewTab />
    </a>
  );
}

/** The page's Atom feed as a key action in the navy hero. */
export function HeroFeedLink({
  href,
  what,
  children = "Feed",
}: {
  href: string;
  what: string;
  children?: ReactNode;
}) {
  return (
    <a href={href} type="application/atom+xml" className={buttonClass("on-dark", "large")}>
      <RssIcon />
      {children}
      <span className="sr-only">: Atom feed of {what}</span>
    </a>
  );
}

/** "12 exploited" in red, to the page's exploited Advisories; nothing when there are none. */
export function HeroExploitedLink({ here, count }: { here: RouteLink; count: number | undefined }) {
  if (!count) return null;
  return (
    <Link {...exploitedOf(here)} className={buttonClass("red", "large")}>
      <FlameIcon />
      {countText(count)} exploited
    </Link>
  );
}

/** "Suggest a product", on the pages that list what is tracked. */
export function SuggestProductLink() {
  return (
    <Link to="/suggest" className={buttonClass("on-dark", "large")}>
      <PlusIcon />
      Suggest a product
    </Link>
  );
}

const exploitedOf = (here: RouteLink): RouteLink => ({
  ...here,
  search: { tab: "advisories", exploited: true },
});

/**
 * The hero tiles of a page about one thing: its Advisories, those exploited and those
 * critical. Each opens the page's own list with that filter.
 */
export function advisoryCountStats(
  here: RouteLink,
  counts: {
    advisories: number | undefined;
    exploited: number | undefined;
    critical: number | undefined;
  },
): HeroStat[] {
  return [
    {
      label: "Advisories",
      value: countText(counts.advisories),
      link: { ...here, search: { tab: "advisories" } },
    },
    {
      label: "Exploited",
      value: countText(counts.exploited),
      detail: "in CISA KEV",
      tone: "red",
      link: exploitedOf(here),
    },
    {
      label: "Critical",
      value: countText(counts.critical),
      tone: "red",
      link: { ...here, search: { tab: "advisories", severity: "critical" } },
    },
  ];
}
