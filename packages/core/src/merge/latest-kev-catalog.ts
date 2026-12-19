import { z } from "zod";
import { parseAlias } from "../domain/advisory.ts";

/**
 * A CVE counts as Exploited only while it is in the latest CISA KEV catalog
 * download (ADR-0026). The KEV adapter stores, besides one record per CVE,
 * one list record naming every CVE of the latest catalog it downloaded:
 * Source `cisa-kev`, external ID `kev-catalog-cve-list`, payload
 * `{ catalogVersion, dateReleased, cveIds }`. That record is never read as
 * an Advisory; the rebuild reads it with this module instead.
 *
 * These names mirror the adapter's own (`CISA_KEV_CATALOG_LIST_ID` and
 * `isInLatestKevCatalog`), which own the contract.
 */

export const KEV_SOURCE_ID = "cisa-kev";
export const KEV_CATALOG_LIST_EXTERNAL_ID = "kev-catalog-cve-list";

const catalogListSchema = z.object({
  catalogVersion: z.string(),
  dateReleased: z.string(),
  cveIds: z.array(z.string()),
});

/**
 * The CVE IDs, in canonical form, that the stored list record names. No
 * record yet (`undefined`), or one that does not have the agreed shape,
 * names none: then nothing is Exploited, rather than trusting stale records.
 */
export function cveIdsInLatestKevCatalog(listPayload: unknown): ReadonlySet<string> {
  const parsed = catalogListSchema.safeParse(listPayload);
  if (!parsed.success) return new Set();
  const ids = new Set<string>();
  for (const raw of parsed.data.cveIds) {
    const alias = parseAlias(raw);
    if (alias.kind === "CVE") ids.add(alias.id);
  }
  return ids;
}
