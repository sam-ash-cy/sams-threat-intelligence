import type { AdvisoryFilter } from "../category/advisory-filter.ts";
import type { SourceTerms } from "../sources/source-terms.ts";
import type { Identifier } from "./identifier.ts";
import { normaliseName } from "./identifier.ts";

/**
 * Identifier kinds a Category may ask to watch in full (ADR-0027): a Source
 * that lists every item of that kind (Wordfence) then keeps all of them, not
 * only the slugs the Catalog names.
 */
export const WATCH_ALL_KINDS = ["wordpress-plugin", "wordpress-theme"] as const;
export type WatchAllKind = (typeof WATCH_ALL_KINDS)[number];

/** What fills a Category's main list (ADR-0039). */
export const CATEGORY_KINDS = ["products", "advisory-filter", "feed", "directory"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/** Lucide icon names the website bundles; a Category may use only these (ADR-0039). */
export const CATEGORY_ICONS = [
  "book-open",
  "brain",
  "bug",
  "building-2",
  "cloud",
  "code",
  "cpu",
  "database",
  "eye",
  "factory",
  "file-text",
  "flame",
  "folder",
  "globe",
  "graduation-cap",
  "key-round",
  "landmark",
  "link",
  "lock",
  "mail",
  "network",
  "newspaper",
  "package",
  "radar",
  "scale",
  "search",
  "server",
  "shield",
  "skull",
  "smartphone",
  "triangle-alert",
  "wrench",
  "zap",
] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

/** A stored icon name, or null when it is no longer on the allow-list (a later release dropped it). */
export function knownCategoryIcon(name: string | null): CategoryIcon | null {
  return (CATEGORY_ICONS as readonly (string | null)[]).includes(name)
    ? (name as CategoryIcon)
    : null;
}

/** Categories nest at most this deep: section, group, leaf (ADR-0039). */
export const MAX_CATEGORY_DEPTH = 3;

/** An official link on a Category page; always https (ADR-0039, ADR-0022). */
export interface CategoryLink {
  readonly label: string;
  readonly url: string;
}

/** A parent Category, and this Category's place among that parent's children. */
export interface CategoryParent {
  readonly slug: string;
  readonly position: number;
}

/** Who publishes a feed, from our own configuration, never the feed (ADR-0042). */
export const PUBLISHER_KINDS = ["official", "vendor", "project", "research", "outlet"] as const;
export type PublisherKind = (typeof PUBLISHER_KINDS)[number];

/** A feed's terms as the Catalog records them: the Source terms and the page they were read on (ADR-0043). */
export interface CatalogFeedTerms extends SourceTerms {
  readonly termsUrl: string;
  /** The licence the feed is published under, such as "Open Government Licence v3.0", and its page. */
  readonly licence?: string;
  readonly licenceUrl?: string;
}

/**
 * An RSS or Atom feed a Category owns (ADR-0042). Its items become Bulletins
 * with no Product; one feed URL may serve several Categories, never a Product too.
 */
export interface CategoryFeed {
  readonly url: string;
  /** Our own name for who publishes it, such as "CISA". */
  readonly publisher: string;
  readonly publisherKind: PublisherKind;
  /** Null until read: the feed then gets the conservative default, title and link only (ADR-0043). */
  readonly terms: CatalogFeedTerms | null;
}

/**
 * An RSS or Atom feed a Product owns (ADR-0012). Its publisher, kind and
 * terms are optional: left out, the feed is named after its host, shows no
 * publisher label and gets the conservative terms (ADR-0042, ADR-0043).
 */
export interface ProductFeed {
  readonly url: string;
  readonly publisher: string | null;
  readonly publisherKind: PublisherKind | null;
  readonly terms: CatalogFeedTerms | null;
}

/**
 * A label that groups Products for browsing. Categories form a shallow tree
 * (several parents allowed), and each has a kind (ADR-0039).
 */
export interface Category {
  readonly slug: string;
  readonly name: string;
  /** Kinds this Category watches in full; usually empty, `products` kind only (ADR-0027). */
  readonly watchAll: readonly WatchAllKind[];
  readonly kind: CategoryKind;
  readonly description: string | null;
  readonly icon: CategoryIcon | null;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  /**
   * Shown in navigation only once it has content (ADR-0039). Null when a
   * catalog file leaves it out: the import makes it active once it has content.
   */
  readonly active: boolean | null;
  readonly featured: boolean;
  /** A top-level section of the navigation (ADR-0040). A section has no parent. */
  readonly section: boolean;
  /** The saved Advisory filter, `advisory-filter` kind only. Its closed schema is ADR-0041. */
  readonly filter: AdvisoryFilter | null;
  readonly links: readonly CategoryLink[];
  /** The feeds it owns, shown as its news (ADR-0042). Any kind may own feeds. */
  readonly feeds: readonly CategoryFeed[];
  /** Once sections exist, every active Category other than a section has at least one. */
  readonly parents: readonly CategoryParent[];
  /**
   * True when a catalog file leaves `parents` out: the import keeps the parents
   * the Category has in the database, so reloading an older file never orphans it.
   */
  readonly keepsDatabaseParents?: boolean;
  /** Slugs of related Categories. */
  readonly related: readonly string[];
}

/**
 * A technology being watched. It sits in any number of Categories and carries
 * the Identifiers used to Match Advisories to it (ADR-0004, ADR-0005).
 */
export interface Product {
  readonly slug: string;
  readonly name: string;
  /** Category slugs. */
  readonly categories: readonly string[];
  readonly identifiers: readonly Identifier[];
  /** RSS/Atom feeds owned by this Product; their posts become Bulletins (ADR-0012). */
  readonly feeds: readonly ProductFeed[];
  /** The slug of the Vendor that makes it, if any (ADR-0060). */
  readonly vendor: string | null;
  /** Our own short text, from the Catalog only (ADR-0061). */
  readonly description: string | null;
  /** Its official https website (ADR-0061). */
  readonly website: string | null;
}

/** Kinds of a Vendor's name in outside systems (ADR-0060). Never used to match Advisories. */
export const VENDOR_NAME_KINDS = ["cpe-vendor", "cve-vendor"] as const;
export type VendorNameKind = (typeof VENDOR_NAME_KINDS)[number];

/** A Vendor's name in an outside system: the vendor part of a CPE, or as written in CVE records. */
export interface VendorName {
  readonly kind: VendorNameKind;
  readonly value: string;
}

/**
 * The key two Vendor names share when they name the same vendor: a CPE vendor
 * lower-cased, a CVE vendor normalised like CVE names (`normaliseName`).
 */
export function vendorNameKey(name: VendorName): string {
  return name.kind === "cpe-vendor" ? name.value.trim().toLowerCase() : normaliseName(name.value);
}

/** The company or project that makes Products; a curated record (ADR-0060). */
export interface Vendor {
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly website: string | null;
  /** Its security or PSIRT page, https. */
  readonly securityUrl: string | null;
  readonly names: readonly VendorName[];
}

/** The full set of Vendors, Products and Categories being watched. */
export interface Catalog {
  readonly categories: readonly Category[];
  readonly products: readonly Product[];
  readonly vendors: readonly Vendor[];
}
