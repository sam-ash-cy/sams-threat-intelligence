import { truncateText } from "./adapters/product-feeds/html-to-plain-text.ts";

/**
 * What each Source's terms let us store, show and reuse (ADR-0043). Written in
 * our own code, never taken from Source data. Unknown is not permission: a
 * Source whose terms are `unknown` or `needs-review` gets the conservative
 * handling (metadata and a link, no excerpt, no export).
 */

export const TERMS_STORE = ["full", "metadata-only"] as const;
export const TERMS_DISPLAY = ["full", "excerpt", "link-only"] as const;
export const TERMS_REDISTRIBUTE = ["allowed", "share-alike", "not-allowed", "unknown"] as const;
export const TERMS_COMMERCIAL = [
  "allowed",
  "non-commercial",
  "permission-required",
  "unknown",
] as const;
export const TERMS_LOGOS = ["allowed", "not-allowed"] as const;
export const TERMS_REVIEW = ["reviewed", "needs-review"] as const;

export interface SourceTerms {
  /** Our own credit line, shown on the About page and where the data is shown. Links, licence and notices are in the Source's `attribution`. */
  readonly credit: string;
  readonly store: (typeof TERMS_STORE)[number];
  readonly display: (typeof TERMS_DISPLAY)[number];
  readonly redistribute: (typeof TERMS_REDISTRIBUTE)[number];
  /** The site is treated as possibly commercial (ADR-0043). */
  readonly commercial: (typeof TERMS_COMMERCIAL)[number];
  readonly logos: (typeof TERMS_LOGOS)[number];
  /** The day the terms were last read, `YYYY-MM-DD`. */
  readonly reviewedAt: string;
  readonly review: (typeof TERMS_REVIEW)[number];
  /** Short text shown on the Source's About entry. */
  readonly caveats: string;
}

/** True when the site may not use data on these terms while it may be commercial. */
export function blocksCommercialUse(terms: Pick<SourceTerms, "commercial">): boolean {
  return terms.commercial === "non-commercial" || terms.commercial === "permission-required";
}

/** What a feed gets until the Catalog says more: metadata and a link only (ADR-0043). */
export function defaultFeedTerms(host: string): SourceTerms {
  return {
    credit: `Headlines and links from ${host}.`,
    store: "full",
    display: "link-only",
    redistribute: "unknown",
    commercial: "unknown",
    logos: "not-allowed",
    reviewedAt: "2026-12-20",
    review: "needs-review",
    caveats:
      "Terms not yet read. Show the title and a link only. A feed that answers is not permission to republish it.",
  };
}

/** The longest excerpt of a news item shown, when its feed's terms allow one (ADR-0042). */
export const MAX_NEWS_EXCERPT_LENGTH = 280;

/**
 * The part of a feed item's summary a Visitor may see: none unless the terms
 * were read and allow more than a link (ADR-0042, ADR-0043).
 */
export function shownNewsExcerpt(
  summary: string,
  terms: Pick<SourceTerms, "display" | "review"> | undefined,
): string {
  if (terms === undefined || terms.review !== "reviewed" || terms.display === "link-only")
    return "";
  return truncateText(summary, MAX_NEWS_EXCERPT_LENGTH);
}
