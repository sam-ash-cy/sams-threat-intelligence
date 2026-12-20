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
  /** Who publishes the data, e.g. "GitHub". */
  readonly publisher: string;
  readonly homeUrl: string;
  readonly termsUrl: string;
  /** An SPDX ID (`CC0-1.0`, `CC-BY-4.0`) or `custom`. */
  readonly licence: string;
  /** Our own credit line, shown on the About page and where the data is shown. */
  readonly attribution: string;
  /** Notices the terms require us to show, such as NVD's "not endorsed" line. */
  readonly notices: readonly string[];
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
    publisher: host,
    homeUrl: `https://${host}/`,
    termsUrl: `https://${host}/`,
    licence: "custom",
    attribution: `Headlines and links from ${host}.`,
    notices: [],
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
