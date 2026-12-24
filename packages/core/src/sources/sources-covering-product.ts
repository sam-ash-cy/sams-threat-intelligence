import { replacesKeywords } from "../domain/identifier.ts";
import { feedSourceId } from "./adapters/product-feeds/product-feed-source.ts";
import type { Source } from "./source.ts";

/** A Source that can report on a Product, and the Identifiers or feed it reports through. */
export interface CoveringSource<S> {
  readonly source: S;
  /** Labels of the Product's Identifiers it matches on, or the feed's URL. */
  readonly matchesOn: string[];
}

/** The vendor of the CPE in an Identifier label such as `cpe cpe:2.3:a:php:php`. */
function cpeVendorIn(label: string): string | undefined {
  return /cpe:2\.3:[^:]*:([^:]+)/i.exec(label)?.[1]?.toLowerCase();
}

/**
 * The Sources that can find Advisories or Bulletins for one Product, in the
 * order given (ADR-0034). Derived from our own Source definitions
 * (`Source.matchesOn`), never from Source data: an Identifier Source covers
 * the Product through each Identifier of a kind it matches on, and a feed
 * Source covers the Product that lists the feed. Keywords count only for a
 * Product with no other Identifier, as in matching (ADR-0005).
 */
export function sourcesCoveringProduct<
  S extends Pick<Source, "id" | "matchesOn" | "coverageCpeVendors">,
>(
  product: {
    readonly identifiers: readonly { readonly kind: string; readonly label: string }[];
    readonly feeds: readonly string[];
  },
  sources: readonly S[],
): CoveringSource<S>[] {
  const onlyKeywords = !product.identifiers.some((i) => replacesKeywords(i.kind));
  const used = product.identifiers.filter((i) => onlyKeywords || i.kind !== "keyword");
  const feedById = new Map(product.feeds.map((url) => [feedSourceId(url), url]));
  const covering: CoveringSource<S>[] = [];
  for (const source of sources) {
    const kinds: readonly string[] = source.matchesOn ?? [];
    const vendors = source.coverageCpeVendors;
    const counts = (i: { kind: string; label: string }) =>
      kinds.includes(i.kind) &&
      (vendors === undefined || (i.kind === "cpe" && vendors.includes(cpeVendorIn(i.label) ?? "")));
    const feed = feedById.get(source.id);
    const matchesOn = feed === undefined ? used.filter(counts).map((i) => i.label) : [feed];
    if (matchesOn.length > 0) covering.push({ source, matchesOn });
  }
  return covering;
}
