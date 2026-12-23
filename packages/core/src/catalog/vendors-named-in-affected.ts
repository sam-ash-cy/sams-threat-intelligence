import type { VendorName } from "../domain/catalog.ts";
import type { Identifier } from "../domain/identifier.ts";
import { cpeComponents } from "../matching/cpe-prefix-covers.ts";

/** A vendor an Advisory names, and the product it names with it. */
export interface NamedVendorProduct {
  readonly vendor: VendorName;
  /** The CPE's product part, or the product as written in the CVE record. */
  readonly product: string;
}

/**
 * The vendors an Advisory's affected list names: each CPE's vendor part and
 * each CVE vendor name (ADR-0060). Used only to find missing Products
 * (`catalog:gaps`), never to match.
 */
export function vendorsNamedInAffected(
  affected: readonly { readonly identifier: Identifier }[],
): NamedVendorProduct[] {
  const found: NamedVendorProduct[] = [];
  for (const { identifier } of affected) {
    if (identifier.kind === "cpe") {
      const parts = cpeComponents(identifier.cpe);
      const [, vendor, product] = parts ?? [];
      if (vendor && product && vendor !== "*" && vendor !== "-") {
        found.push({ vendor: { kind: "cpe-vendor", value: vendor }, product });
      }
    } else if (identifier.kind === "cve-name") {
      found.push({
        vendor: { kind: "cve-vendor", value: identifier.vendor },
        product: identifier.product,
      });
    }
  }
  return found;
}
