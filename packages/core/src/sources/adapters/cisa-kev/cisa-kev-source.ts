import { z } from "zod";
import type { Source, SyncCursor } from "../../source.ts";
import { readResponseShape } from "../read-response-shape.ts";

/**
 * CISA KEV: the Known Exploited Vulnerabilities catalog (ADR-0006, ADR-0018),
 * one JSON file of every CVE CISA knows is exploited. Its records later mark
 * Advisories as Exploited (CONTEXT.md); that is the matcher's job, not this
 * adapter's.
 *
 *   GET https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json
 *
 * Each Sync makes one conditional request (ADR-0008): an unchanged catalog
 * costs a 304 and changes nothing. A changed one is yielded whole, one draft
 * per CVE; storing skips the ones whose payload did not change. No key.
 *
 * Removals (ADR-0025): after the CVE records, one more record lists every CVE
 * in this catalog. A CVE counts as Exploited only while that list holds it,
 * which `cveIdsInLatestKevCatalog` reads. It is one row, stored last, so a Sync
 * that stops part way leaves the previous list whole. A catalog that is empty
 * or does not match its own `count` fails the Sync, so a broken download can
 * never clear the list.
 */

export const CISA_KEV_SOURCE_ID = "cisa-kev";
export const CISA_KEV_HOST = "www.cisa.gov";
export const CISA_KEV_URL = `https://${CISA_KEV_HOST}/sites/default/files/feeds/known_exploited_vulnerabilities.json`;

const vulnerabilitySchema = z.looseObject({
  cveID: z.string().regex(/^CVE-\d{4}-\d{4,}$/),
  dateAdded: z.iso.date(),
});

const catalogSchema = z
  .looseObject({
    catalogVersion: z.string().max(64),
    dateReleased: z.string().max(64),
    count: z.number().int().positive(),
    vulnerabilities: z.array(vulnerabilitySchema).min(1),
  })
  // A cut-short download must not shrink the list of Exploited CVEs.
  .refine((catalog) => catalog.vulnerabilities.length === catalog.count);

/** The external ID of the record that lists the latest catalog's CVEs. */
export const CISA_KEV_CATALOG_LIST_ID = "kev-catalog-cve-list";

/** The payload of that record. */
export type CisaKevCatalogList = {
  catalogVersion: string;
  dateReleased: string;
  cveIds: string[];
};

export const cisaKevSource: Source = {
  id: CISA_KEV_SOURCE_ID,
  route: "aggregator",
  key: "none",
  // One request a Sync; this only guards against a runaway.
  rateLimit: { requests: 1, perSeconds: 10 },
  allowedHosts: [CISA_KEV_HOST],
  attribution: {
    name: "CISA Known Exploited Vulnerabilities",
    homepage: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
    termsUrl: "https://github.com/cisagov/kev-data/blob/develop/LICENSE",
    notice: "Use of this data does not imply endorsement by CISA or DHS.",
    licence: "CC0 1.0",
  },
  terms: {
    publisher: "CISA",
    homeUrl: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
    termsUrl: "https://github.com/cisagov/kev-data/blob/develop/LICENSE",
    licence: "CC0-1.0",
    attribution: "Known Exploited Vulnerabilities Catalog from CISA.",
    notices: ["Use of this data does not imply endorsement by CISA or DHS."],
    store: "full",
    display: "full",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-20",
    review: "reviewed",
    caveats: "Published under CC0 1.0 (kev-data).",
  },
  async *sync({ request }) {
    const response = await request.fetch(CISA_KEV_URL, { conditional: true });
    if (response.notModified) return undefined;
    const catalog = readResponseShape(response, catalogSchema, "the CISA KEV catalog");
    for (const vulnerability of catalog.vulnerabilities) {
      yield {
        sourceId: CISA_KEV_SOURCE_ID,
        externalId: vulnerability.cveID,
        payload: vulnerability,
        // KEV records carry no modified date; `dateAdded` stays in the payload.
        modifiedAt: null,
      };
    }
    // Last, so it is only replaced once every CVE record above is stored.
    const catalogList: CisaKevCatalogList = {
      catalogVersion: catalog.catalogVersion,
      dateReleased: catalog.dateReleased,
      cveIds: catalog.vulnerabilities.map((v) => v.cveID),
    };
    yield {
      sourceId: CISA_KEV_SOURCE_ID,
      externalId: CISA_KEV_CATALOG_LIST_ID,
      payload: catalogList,
      modifiedAt: null,
    };
    // Kept for the Admin to see which catalog was last read; the ETag does the work.
    const next: SyncCursor = {
      catalogVersion: catalog.catalogVersion,
      dateReleased: catalog.dateReleased,
    };
    return next;
  },
};
