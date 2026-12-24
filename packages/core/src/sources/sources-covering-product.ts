import { replacesKeywords } from "../domain/identifier.ts";
import { feedSourceId } from "./adapters/product-feeds/product-feed-source.ts";
import type { Source } from "./source.ts";

/** A Source that can report on a Product, and the Identifiers or feed it reports through. */
export interface CoveringSource<S> {
  readonly source: S;
  /** Labels of the Product's Identifiers it matches on, or the feed's URL. */
  readonly matchesOn: string[];
}

/**
 * The Sources that can find Advisories or Bulletins for one Product, in the
 * order given (ADR-0034). Derived from our own Source definitions
 * (`Source.matchesOn`), never from Source data: an Identifier Source covers
 * the Product through each Identifier of a kind it matches on, and a feed
 * Source covers the Product that lists the feed. Keywords count only for a
 * Product with no other Identifier, as in matching (ADR-0005).
 */
export function sourcesCoveringProduct<S extends Pick<Source, "id" | "matchesOn">>(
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
    const feed = feedById.get(source.id);
    const matchesOn =
      feed === undefined ? used.filter((i) => kinds.includes(i.kind)).map((i) => i.label) : [feed];
    if (matchesOn.length > 0) covering.push({ source, matchesOn });
  }
  return covering;
}
