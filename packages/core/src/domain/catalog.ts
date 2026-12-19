import type { Identifier } from "./identifier.ts";

/**
 * A label that groups Products for browsing. Categories are flat (ADR-0004).
 */
export interface Category {
  readonly slug: string;
  readonly name: string;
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
