import {
  type AdvisoryDraftReader,
  buildCatalogMatchIndex,
  cpeComponents,
  describeStatedVersions,
  type Identifier,
  matchAdvisoryToProducts,
  type PageCursor,
  type ProductFixesQuery,
  type ProductFixesResponse,
  STATED_VERSIONS_LIMIT,
} from "@sti/core";
import { asc, eq, inArray } from "drizzle-orm";
import { readAdvisoryList } from "../advisories/read-advisory-list.ts";
import { readDraft } from "../advisories/read-advisory-page.ts";
import type { Database } from "../open-db.ts";
import { advisories, identifiers, products, sourceRecords } from "../schema.ts";

type FixItem = ProductFixesResponse["items"][number];

/**
 * A Product's Advisories, newest first and paged as the Advisory list pages
 * them, each with what its Sources state for this Product: the
 * stored affected entries whose Identifier matches one of the Product's,
 * read into affected and fixed versions, and the Patch links typed in each
 * Source's record that names this Product, with the vendor
 * remediations in those records that name it. Null when there is no such Product.
 */
export async function readProductFixes(
  db: Database,
  slug: string,
  query: ProductFixesQuery,
  sources: {
    readonly readers: readonly AdvisoryDraftReader[];
    readonly nameOf: (sourceId: string) => string;
  },
): Promise<{ items: FixItem[]; total: number; next: PageCursor | null } | null> {
  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.slug, slug));
  if (product === undefined) return null;
  const [list, identifierRows] = await Promise.all([
    readAdvisoryList(db, {
      product: [slug],
      cursor: query.cursor,
      limit: query.limit,
      offset: query.offset,
    }),
    db
      .select({ id: identifiers.id, kind: identifiers.kind, data: identifiers.data })
      .from(identifiers)
      .where(eq(identifiers.productId, product.id)),
  ]);
  const ids = list.items.map((a) => a.id);
  if (ids.length === 0) return { items: [], total: list.total, next: list.next };

  // The Product's own Identifiers as a one-Product index, so "is this entry
  // this Product's" follows the matching rules exactly.
  const index = buildCatalogMatchIndex(
    identifierRows.map((r) => ({
      identifierId: r.id,
      productId: product.id,
      identifier: { ...(r.data as object), kind: r.kind } as Identifier,
    })),
  );
  const isThisProduct = (identifier: Identifier) =>
    matchAdvisoryToProducts(
      { identifiers: [identifier], references: [], title: "", description: "" },
      index,
    ).length > 0;

  const rows = await db
    .select({ id: advisories.id, displayId: advisories.displayId, affected: advisories.affected })
    .from(advisories)
    .where(inArray(advisories.displayId, ids));
  const records = await db
    .select({
      advisoryId: sourceRecords.advisoryId,
      sourceId: sourceRecords.sourceId,
      externalId: sourceRecords.externalId,
      modifiedAt: sourceRecords.modifiedAt,
      payload: sourceRecords.payload,
    })
    .from(sourceRecords)
    .where(
      inArray(
        sourceRecords.advisoryId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(sourceRecords.sourceId), asc(sourceRecords.externalId));

  const readers = new Map(sources.readers.map((r) => [r.sourceId, r]));
  const patchesById = new Map<number, Map<string, string>>();
  const remediationsById = new Map<number, Map<string, FixItem["remediations"][number]>>();
  for (const record of records) {
    if (record.advisoryId === null) continue;
    const draft = readDraft(readers.get(record.sourceId), record);
    // Another Product's record may link its own commit: only records naming this Product count.
    if (draft === null) continue;
    const mine = draft.affected.filter((a) => isThisProduct(a.identifier));
    if (mine.length === 0) continue;
    const patches = patchesById.get(record.advisoryId) ?? new Map<string, string>();
    for (const r of draft.references) {
      // Shown as links, so only http(s).
      if (r.type === "patch" && /^https?:\/\//i.test(r.url) && !patches.has(r.url))
        patches.set(r.url, sources.nameOf(record.sourceId));
    }
    patchesById.set(record.advisoryId, patches);
    const remediations = remediationsById.get(record.advisoryId) ?? new Map();
    // One record covers many products: keep what names this one (CSAF and MSRC store the name as the versions).
    const names = new Set(mine.map((a) => a.versions));
    for (const r of draft.remediations ?? []) {
      const named = r.products.filter((name) => names.has(name));
      if (named.length === 0) continue;
      const remediation = {
        sourceId: record.sourceId,
        ...r,
        products: named.slice(0, STATED_VERSIONS_LIMIT),
      };
      // A CVE in two MSRC months or two CSAF documents repeats the same fix.
      remediations.set(JSON.stringify(remediation), remediation);
    }
    remediationsById.set(record.advisoryId, remediations);
  }

  const byDisplayId = new Map(rows.map((r) => [r.displayId, r]));
  return {
    items: list.items.map((summary) => {
      const row = byDisplayId.get(summary.id);
      const affected = (row?.affected ?? []) as {
        sourceId: string;
        identifier: Identifier;
        versions: unknown;
      }[];
      return {
        ...summary,
        versions: versionsBySource(
          affected.filter((a) => isThisProduct(a.identifier)),
          sources.nameOf,
        ),
        patches: [...(row === undefined ? [] : (patchesById.get(row.id) ?? []))].map(
          ([url, source]) => ({ url, source }),
        ),
        // Vendor fixes first, so the cap never hides that one exists; the Advisory page has them all.
        remediations: [...(row === undefined ? [] : (remediationsById.get(row.id)?.values() ?? []))]
          .sort((a, b) => Number(b.kind === "vendor-fix") - Number(a.kind === "vendor-fix"))
          .slice(0, STATED_VERSIONS_LIMIT),
      };
    }),
    total: list.total,
    next: list.next,
  };
}

/**
 * Each Source's entries for the Product together, in the order stored. A CPE
 * with no range names its version in the CPE itself, so that version is
 * what it says is affected.
 */
function versionsBySource(
  entries: readonly { sourceId: string; identifier: Identifier; versions: unknown }[],
  nameOf: (sourceId: string) => string,
): FixItem["versions"] {
  const bySource = new Map<string, { affected: Set<string>; fixed: Set<string> }>();
  for (const e of entries) {
    const stated = describeStatedVersions(e.sourceId, e.versions);
    if (stated.affected.length === 0 && e.identifier.kind === "cpe") {
      const v = cpeComponents(e.identifier.cpe)?.[3];
      if (v !== undefined && v !== "*" && v !== "-" && v !== "") stated.affected.push(v);
    }
    const s = bySource.get(e.sourceId) ?? { affected: new Set(), fixed: new Set() };
    for (const a of stated.affected) s.affected.add(a);
    for (const f of stated.fixed) s.fixed.add(f);
    bySource.set(e.sourceId, s);
  }
  return [...bySource].map(([sourceId, s]) => ({
    sourceId,
    source: nameOf(sourceId),
    affected: [...s.affected].slice(0, STATED_VERSIONS_LIMIT),
    fixed: [...s.fixed].slice(0, STATED_VERSIONS_LIMIT),
  }));
}
