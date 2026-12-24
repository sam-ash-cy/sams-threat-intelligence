/**
 * Identifiers: precise names for a Product in an outside system (ADR-0005, catalog/README.md).
 */

export const IDENTIFIER_KINDS = [
  "package",
  "cpe",
  "wordpress-plugin",
  "wordpress-theme",
  "github-repo",
  "cve-name",
  "endoflife-date",
  "keyword",
] as const;

export type IdentifierKind = (typeof IDENTIFIER_KINDS)[number];

/**
 * Whether a Product with this Identifier still needs its keywords to find
 * Advisories (ADR-0005): `endoflife-date` names it for lifecycle data only
 * (ADR-0045), so it does not switch keyword matching off.
 */
export function replacesKeywords(kind: string): boolean {
  return kind !== "keyword" && kind !== "endoflife-date";
}

/** The Match tier an Identifier kind produces (ADR-0005). */
export type MatchTier = "exact" | "name" | "possible";

export const MATCH_TIERS = ["exact", "name", "possible"] as const satisfies readonly MatchTier[];

/** The Admin's verdict on a possible Match (ADR-0051). */
export const MATCH_DECISIONS = ["confirmed", "rejected"] as const;
export type MatchDecision = (typeof MATCH_DECISIONS)[number];

export type Identifier =
  | { readonly kind: "package"; readonly ecosystem: string; readonly name: string }
  | { readonly kind: "cpe"; readonly cpe: string }
  | { readonly kind: "wordpress-plugin"; readonly slug: string }
  | { readonly kind: "wordpress-theme"; readonly slug: string }
  | { readonly kind: "github-repo"; readonly repo: string }
  | { readonly kind: "cve-name"; readonly vendor: string; readonly product: string }
  | { readonly kind: "endoflife-date"; readonly product: string }
  | { readonly kind: "keyword"; readonly keyword: string };

export function matchTierFor(kind: IdentifierKind): MatchTier {
  switch (kind) {
    case "package":
    case "cpe":
    case "wordpress-plugin":
    case "wordpress-theme":
    case "github-repo":
    case "endoflife-date":
      return "exact";
    case "cve-name":
      return "name";
    case "keyword":
      return "possible";
  }
}

/**
 * Normalises a vendor or product name as written in CVE records, so that
 * "PHP Group" equals "php  group" and "Drupal core" equals "drupal-core".
 * Names must then be compared for equality, never containment (ADR-0005).
 */
export function normaliseName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The canonical lookup key of an Identifier. Two Identifiers with the same kind
 * and key name the same thing; the database enforces this (ADR-0020).
 */
export function identifierKey(identifier: Identifier): string {
  switch (identifier.kind) {
    case "package":
      return `${identifier.ecosystem}:${identifier.name}`;
    case "cpe":
      return identifier.cpe.toLowerCase();
    case "wordpress-plugin":
    case "wordpress-theme":
      return identifier.slug.toLowerCase();
    case "github-repo":
      return identifier.repo.toLowerCase();
    case "cve-name":
      return `${normaliseName(identifier.vendor)}/${normaliseName(identifier.product)}`;
    case "endoflife-date":
      return identifier.product.toLowerCase();
    case "keyword":
      return normaliseName(identifier.keyword);
  }
}

/** A short human-readable form, used in error messages and the UI. */
export function describeIdentifier(identifier: Identifier): string {
  switch (identifier.kind) {
    case "package":
      return `package ${identifier.ecosystem}/${identifier.name}`;
    case "cve-name":
      return `cve-name ${identifier.vendor} / ${identifier.product}`;
    case "keyword":
      return `keyword "${identifier.keyword}"`;
    default:
      return `${identifier.kind} ${identifierKey(identifier)}`;
  }
}
