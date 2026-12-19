import type { Identifier } from "./identifier.ts";

/**
 * Identifier kinds a Category may ask to watch in full (ADR-0027): a Source
 * that lists every item of that kind (Wordfence) then keeps all of them, not
 * only the slugs the Catalog names.
 */
export const WATCH_ALL_KINDS = ["wordpress-plugin", "wordpress-theme"] as const;
export type WatchAllKind = (typeof WATCH_ALL_KINDS)[number];

/**
 * A label that groups Products for browsing. Categories are flat (ADR-0004).
 */
export interface Category {
  readonly slug: string;
  readonly name: string;
  /** Kinds this Category watches in full; usually empty (ADR-0027). */
  readonly watchAll: readonly WatchAllKind[];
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
  readonly feeds: readonly string[];
}

/** The full set of Products and Categories being watched. */
export interface Catalog {
  readonly categories: readonly Category[];
  readonly products: readonly Product[];
}
