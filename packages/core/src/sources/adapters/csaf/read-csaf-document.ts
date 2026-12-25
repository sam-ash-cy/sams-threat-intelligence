import { z } from "zod";
import { CVE_ID_PATTERN } from "../read-source-fields.ts";

/**
 * Reads a CSAF 2.0 document into one Source Record payload per
 * CVE it describes. The document is untrusted: only the fields read here are
 * validated, unknown fields are ignored, and sizes are capped.
 *
 * Each payload carries the vulnerability as published, the document fields
 * the reader needs, and the affected products (`known_affected`,
 * `first_affected`, `last_affected`) with their names and any CPE or purl
 * from `product_identification_helper`. Products are resolved here because
 * the product tree is shared by every vulnerability of the document.
 */

/** A product tree nested deeper than this is not read further. */
const MAX_BRANCH_DEPTH = 30;
/** Products read from one document; the rest are ignored. */
const MAX_PRODUCTS = 20_000;
export const MAX_CSAF_VULNERABILITIES = 5_000;

const text = (max: number) => z.string().max(max);

const referenceSchema = z.looseObject({ url: text(2_000), category: text(50).optional() });

const csafDocumentSchema = z.looseObject({
  document: z.looseObject({
    title: text(2_000),
    tracking: z.looseObject({
      id: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .regex(/^[\w.:/-]+$/),
      initial_release_date: text(50),
      current_release_date: text(50),
    }),
    distribution: z
      .looseObject({ tlp: z.looseObject({ label: text(20) }).optional() })
      .optional()
      .catch(undefined),
    references: z.array(referenceSchema).max(500).optional().catch(undefined),
  }),
  product_tree: z.looseObject({}).optional().catch(undefined),
  vulnerabilities: z.array(z.unknown()).max(MAX_CSAF_VULNERABILITIES).optional(),
});

const productIdentificationHelperSchema = z
  .looseObject({
    cpe: text(500).optional().catch(undefined),
    purl: text(1_000).optional().catch(undefined),
  })
  .optional()
  .catch(undefined);

const fullProductNameSchema = z.looseObject({
  product_id: text(200),
  name: text(1_000),
  product_identification_helper: productIdentificationHelperSchema,
});

const relationshipSchema = z.looseObject({
  product_reference: text(200),
  full_product_name: fullProductNameSchema,
});

const vulnerabilityIdSchema = z.looseObject({
  cve: z.string().regex(CVE_ID_PATTERN),
  product_status: z
    .looseObject({
      known_affected: z.array(text(200)).optional(),
      first_affected: z.array(text(200)).optional(),
      last_affected: z.array(text(200)).optional(),
    })
    .optional()
    .catch(undefined),
});

export interface CsafProduct {
  readonly productId: string;
  readonly name: string;
  readonly cpe?: string;
  readonly purl?: string;
}

/** What a CSAF Source Record stores: one CVE of one document. */
export interface CsafRecordPayload {
  readonly document: {
    readonly trackingId: string;
    readonly title: string;
    readonly initialReleaseDate: string;
    readonly currentReleaseDate: string;
    readonly references: readonly { readonly url: string; readonly category?: string }[];
  };
  readonly vulnerability: unknown;
  readonly products: readonly CsafProduct[];
}

export type CsafDocumentReading =
  | { readonly kind: "records"; readonly trackingId: string; readonly records: CsafRecordPayload[] }
  | { readonly kind: "invalid" }
  | { readonly kind: "not-public" };

/** Every product of a CSAF product tree by ID: branches, full product names and relationships. */
export function csafProductsById(productTree: unknown): Map<string, CsafProduct> {
  const products = new Map<string, CsafProduct>();
  const add = (value: unknown) => {
    if (products.size >= MAX_PRODUCTS) return;
    const parsed = fullProductNameSchema.safeParse(value);
    if (!parsed.success || products.has(parsed.data.product_id)) return;
    const { product_id, name, product_identification_helper: helper } = parsed.data;
    products.set(product_id, {
      productId: product_id,
      name,
      ...(helper?.cpe === undefined ? {} : { cpe: helper.cpe }),
      ...(helper?.purl === undefined ? {} : { purl: helper.purl }),
    });
  };
  const walk = (branches: unknown, depth: number) => {
    if (!Array.isArray(branches) || depth > MAX_BRANCH_DEPTH) return;
    for (const branch of branches) {
      if (branch === null || typeof branch !== "object") continue;
      const b = branch as { product?: unknown; branches?: unknown };
      if (b.product !== undefined) add(b.product);
      walk(b.branches, depth + 1);
    }
  };
  if (productTree === null || typeof productTree !== "object") return products;
  const tree = productTree as {
    branches?: unknown;
    full_product_names?: unknown;
    relationships?: unknown;
  };
  walk(tree.branches, 0);
  if (Array.isArray(tree.full_product_names)) for (const p of tree.full_product_names) add(p);
  if (Array.isArray(tree.relationships)) {
    for (const value of tree.relationships) {
      const parsed = relationshipSchema.safeParse(value);
      if (!parsed.success) continue;
      const { full_product_name: combined, product_reference } = parsed.data;
      add(combined);
      // "X installed on Y" names no CPE of its own: it is X, so it takes X's.
      const own = products.get(combined.product_id);
      const referenced = products.get(product_reference);
      if (own !== undefined && own.cpe === undefined && own.purl === undefined && referenced) {
        products.set(own.productId, {
          ...own,
          ...(referenced.cpe === undefined ? {} : { cpe: referenced.cpe }),
          ...(referenced.purl === undefined ? {} : { purl: referenced.purl }),
        });
      }
    }
  }
  return products;
}

/**
 * Reads one CSAF document. Gives `invalid` when it is not a CSAF document of
 * the expected shape, and `not-public` unless its TLP label is WHITE or
 * CLEAR (a missing or unreadable label is not public): such a document is never stored.
 */
export function readCsafDocument(json: unknown): CsafDocumentReading {
  const parsed = csafDocumentSchema.safeParse(json);
  if (!parsed.success) return { kind: "invalid" };
  const { document, product_tree, vulnerabilities = [] } = parsed.data;
  // Only a label that says so makes a document public: a missing or unreadable one does not.
  const tlp = document.distribution?.tlp?.label.toUpperCase();
  if (tlp !== "WHITE" && tlp !== "CLEAR") return { kind: "not-public" };
  const products = csafProductsById(product_tree);
  const records: CsafRecordPayload[] = [];
  const seen = new Set<string>();
  for (const vulnerability of vulnerabilities) {
    const ids = vulnerabilityIdSchema.safeParse(vulnerability);
    // A vulnerability without a CVE has no Alias to merge by.
    if (!ids.success || seen.has(ids.data.cve)) continue;
    seen.add(ids.data.cve);
    const status = ids.data.product_status;
    const affectedIds = new Set([
      ...(status?.known_affected ?? []),
      ...(status?.first_affected ?? []),
      ...(status?.last_affected ?? []),
    ]);
    records.push({
      document: {
        trackingId: document.tracking.id,
        title: document.title,
        initialReleaseDate: document.tracking.initial_release_date,
        currentReleaseDate: document.tracking.current_release_date,
        references: (document.references ?? []).map((r) => ({
          url: r.url,
          ...(r.category === undefined ? {} : { category: r.category }),
        })),
      },
      vulnerability,
      products: [...affectedIds].flatMap((id) => {
        const product = products.get(id);
        return product === undefined ? [] : [product];
      }),
    });
  }
  return { kind: "records", trackingId: document.tracking.id, records };
}
