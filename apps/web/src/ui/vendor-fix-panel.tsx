import type { AdvisoryPageResponse, RemediationKind } from "@sti/core";
import { Card } from "./card.tsx";
import { ExternalLink } from "./external-link.tsx";
import { SectionHeading } from "./section-heading.tsx";

export type VendorRemediation = AdvisoryPageResponse["remediations"][number];

/** The order and words remediations are grouped under (ADR-0046). */
const GROUPS: readonly { kind: RemediationKind; label: string }[] = [
  { kind: "vendor-fix", label: "Vendor fix" },
  { kind: "workaround", label: "Workaround" },
  { kind: "mitigation", label: "Mitigation" },
  { kind: "no-fix-planned", label: "No fix planned" },
  { kind: "none-available", label: "No fix available yet" },
];

/** More product names than this fold into a disclosure. */
const PRODUCTS_SHOWN = 3;

/**
 * What the vendor says to do, from CSAF and MSRC records: fixes, workarounds
 * and mitigations, each with the vendor's own product names and its Source
 * (ADR-0046). Renders nothing for an empty list; the page decides whether the
 * section shows. `sourceName` turns a Source ID into its display name.
 */
export function VendorFixPanel({
  remediations,
  sourceName = (id) => id,
}: {
  remediations: readonly VendorRemediation[];
  sourceName?: (sourceId: string) => string;
}) {
  if (remediations.length === 0) return null;
  return (
    <Card as="section">
      <SectionHeading>Vendor fixes</SectionHeading>
      {GROUPS.map(({ kind, label }) => {
        const items = remediations.filter((r) => r.kind === kind);
        if (items.length === 0) return null;
        return (
          <div key={kind} className="mb-3 last:mb-0">
            <SectionHeading level={3}>{label}</SectionHeading>
            <ul className="space-y-2">
              {items.map((r) => (
                <li key={`${r.sourceId} ${r.details} ${r.url} ${r.products.join(" ")}`}>
                  {/* The vendor's text as plain text; React escapes it (ADR-0022). */}
                  {r.details !== null && <p className="whitespace-pre-line">{r.details}</p>}
                  {r.url !== null && <ExternalLink href={r.url} />}
                  <AppliesTo products={r.products} />
                  <p className="text-text-secondary text-xs">From {sourceName(r.sourceId)}</p>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </Card>
  );
}

function AppliesTo({ products }: { products: readonly string[] }) {
  if (products.length === 0) return null;
  if (products.length <= PRODUCTS_SHOWN) {
    return <p className="text-text-secondary">For {products.join(", ")}</p>;
  }
  return (
    <details className="text-text-secondary">
      <summary className="cursor-pointer">For {products.length} products</summary>
      <ul className="mt-1 list-disc pl-5">
        {products.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </details>
  );
}
