/**
 * CPE matching for the exact tier (ADR-0005), version-agnostic (ADR-0011).
 *
 * A Catalog CPE is a prefix such as `cpe:2.3:a:php:php`: part, vendor and
 * product, and optionally more. An Advisory's CPE, such as
 * `cpe:2.3:a:php:php:8.1.0:*:*:*:*:*:*:*`, matches it when every component the
 * Catalog gives is equal, or the Catalog's component is `*`. Components the
 * Catalog leaves out (usually the version) are ignored, so a Product matches
 * whatever version an Advisory names. Components are compared whole, so
 * `php:php` never matches `php:php_imap`.
 */

/** Splits a CPE 2.3 string on unescaped colons, lower-cased. Null if it is not CPE 2.3. */
export function cpeComponents(cpe: string): string[] | null {
  const parts = cpe
    .trim()
    .toLowerCase()
    .split(/(?<!\\):/);
  if (parts[0] !== "cpe" || parts[1] !== "2.3" || parts.length < 5) return null;
  return parts.slice(2);
}

export function cpePrefixCovers(catalogCpe: string, advisoryCpe: string): boolean {
  const prefix = cpeComponents(catalogCpe);
  const full = cpeComponents(advisoryCpe);
  if (prefix === null || full === null || prefix.length > full.length) return false;
  return prefix.every((component, i) => component === "*" || component === full[i]);
}
