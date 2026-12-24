import type { Identifier, MatchTier } from "../domain/identifier.ts";
import {
  identifierKey,
  matchTierFor,
  normaliseName,
  replacesKeywords,
} from "../domain/identifier.ts";
import { cpeComponents, cpePrefixCovers } from "./cpe-prefix-covers.ts";
import { wordpressSlugsFromReferences } from "./wordpress-slugs-from-references.ts";

/**
 * Matches an Advisory to the Catalog's Products by Identifier, in three tiers
 * (ADR-0005). Pure: the caller loads the Catalog's Identifiers once, builds an
 * index, and matches every Advisory against it.
 *
 * - **Exact:** a package (ecosystem and name), a CPE (version ignored, see
 *   `cpePrefixCovers`), a WordPress plugin or theme slug (from the Sources, or
 *   from reference links), or a GitHub repository.
 * - **Name:** the CVE record's vendor and product names, equal after
 *   normalising. Equal, never contained: "Royal Addons for Elementor" is not
 *   "Elementor".
 * - **Possible:** a keyword, only for a Product with no other Identifier. The
 *   keyword must appear in the title or description as whole words.
 *
 * Versions play no part (ADR-0011): a Product matches whatever versions an
 * Advisory names. Each Product is matched once, at its best tier.
 */

/** One Catalog Identifier, as stored, with the Product it belongs to. */
export interface CatalogIdentifier {
  readonly identifierId: number;
  readonly productId: number;
  readonly identifier: Identifier;
}

/** What the matcher needs to know about an Advisory. */
export interface AdvisoryMatchInput {
  /** Identifiers the Sources say are affected (never keywords). */
  readonly identifiers: readonly Identifier[];
  readonly references: readonly string[];
  readonly title: string;
  readonly description: string;
}

export interface AdvisoryMatch {
  readonly productId: number;
  readonly tier: MatchTier;
  /** The Catalog Identifier that matched: the lowest ID at the best tier. */
  readonly identifierId: number;
}

export interface CatalogMatchIndex {
  /** Exact and name Identifiers by kind and normalised key. */
  readonly byKey: ReadonlyMap<string, readonly CatalogIdentifier[]>;
  /** CPEs by part, vendor and product; wildcards in those three are scanned in `wildcardCpes`. */
  readonly cpesByProduct: ReadonlyMap<string, readonly CatalogIdentifier[]>;
  readonly wildcardCpes: readonly CatalogIdentifier[];
  /** Keywords of Products that have no other Identifier, normalised. */
  readonly keywords: readonly { readonly keyword: string; readonly entry: CatalogIdentifier }[];
}

const TIER_RANK: Record<MatchTier, number> = { exact: 0, name: 1, possible: 2 };

/**
 * The key two Identifiers of the same kind share when they name the same
 * thing. Packages ignore case in the ecosystem and name, and PyPI also treats
 * "-", "_" and "." alike (PEP 503); slugs and repositories ignore case; names
 * are normalised (`normaliseName`).
 */
export function matchKey(identifier: Identifier): string {
  if (identifier.kind === "package") {
    const ecosystem = identifier.ecosystem.trim().toLowerCase();
    let name = identifier.name.trim().toLowerCase();
    if (ecosystem === "pypi") name = name.replace(/[-_.]+/g, "-");
    return `package\u0000${ecosystem}\u0000${name}`;
  }
  return `${identifier.kind}\u0000${identifierKey(identifier).trim()}`;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

export function buildCatalogMatchIndex(entries: readonly CatalogIdentifier[]): CatalogMatchIndex {
  const sorted = [...entries].sort((a, b) => a.identifierId - b.identifierId);
  const productsWithOtherIdentifiers = new Set(
    sorted.filter((e) => replacesKeywords(e.identifier.kind)).map((e) => e.productId),
  );
  const byKey = new Map<string, CatalogIdentifier[]>();
  const cpesByProduct = new Map<string, CatalogIdentifier[]>();
  const wildcardCpes: CatalogIdentifier[] = [];
  const keywords: { keyword: string; entry: CatalogIdentifier }[] = [];
  for (const entry of sorted) {
    const { identifier } = entry;
    switch (identifier.kind) {
      case "cpe": {
        const parts = cpeComponents(identifier.cpe);
        if (parts === null) break;
        const head = parts.slice(0, 3);
        if (head.length < 3 || head.includes("*")) wildcardCpes.push(entry);
        else push(cpesByProduct, head.join(":"), entry);
        break;
      }
      case "keyword": {
        const keyword = normaliseName(identifier.keyword);
        if (keyword !== "" && !productsWithOtherIdentifiers.has(entry.productId)) {
          keywords.push({ keyword, entry });
        }
        break;
      }
      default:
        push(byKey, matchKey(identifier), entry);
    }
  }
  return { byKey, cpesByProduct, wildcardCpes, keywords };
}

/** CVE records write "n/a" when they do not know a vendor or product; it names nothing. */
const MEANINGLESS_NAMES = new Set(["", "n a", "na", "unknown", "unspecified"]);

function isMeaningful(identifier: Identifier): boolean {
  if (identifier.kind !== "cve-name") return true;
  return (
    !MEANINGLESS_NAMES.has(normaliseName(identifier.vendor)) &&
    !MEANINGLESS_NAMES.has(normaliseName(identifier.product))
  );
}

export function matchAdvisoryToProducts(
  advisory: AdvisoryMatchInput,
  index: CatalogMatchIndex,
): AdvisoryMatch[] {
  const best = new Map<number, { tier: MatchTier; identifierId: number }>();
  const consider = (entry: CatalogIdentifier) => {
    const tier = matchTierFor(entry.identifier.kind);
    const current = best.get(entry.productId);
    if (
      current === undefined ||
      TIER_RANK[tier] < TIER_RANK[current.tier] ||
      (tier === current.tier && entry.identifierId < current.identifierId)
    ) {
      best.set(entry.productId, { tier, identifierId: entry.identifierId });
    }
  };

  const slugs = wordpressSlugsFromReferences(advisory.references);
  const identifiers: Identifier[] = [
    ...advisory.identifiers,
    ...slugs.plugins.map((slug): Identifier => ({ kind: "wordpress-plugin", slug })),
    ...slugs.themes.map((slug): Identifier => ({ kind: "wordpress-theme", slug })),
  ];

  for (const identifier of identifiers) {
    if (identifier.kind === "keyword" || !isMeaningful(identifier)) continue;
    if (identifier.kind === "cpe") {
      const parts = cpeComponents(identifier.cpe);
      if (parts === null) continue;
      const candidates = [
        ...(index.cpesByProduct.get(parts.slice(0, 3).join(":")) ?? []),
        ...index.wildcardCpes,
      ];
      for (const entry of candidates) {
        if (
          entry.identifier.kind === "cpe" &&
          cpePrefixCovers(entry.identifier.cpe, identifier.cpe)
        ) {
          consider(entry);
        }
      }
      continue;
    }
    for (const entry of index.byKey.get(matchKey(identifier)) ?? []) consider(entry);
  }

  if (index.keywords.length > 0) {
    const text = ` ${normaliseName(`${advisory.title} ${advisory.description}`)} `;
    for (const { keyword, entry } of index.keywords) {
      if (text.includes(` ${keyword} `)) consider(entry);
    }
  }

  return [...best]
    .map(([productId, m]) => ({ productId, tier: m.tier, identifierId: m.identifierId }))
    .sort((a, b) => a.productId - b.productId);
}
