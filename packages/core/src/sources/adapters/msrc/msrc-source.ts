import { z } from "zod";
import { daysBefore } from "../../../domain/dates-and-times.ts";
import { isStorableSourceRecord } from "../../check-source-record-draft.ts";
import type { Source, SyncCursor } from "../../source.ts";
import { fetchListedDocument } from "../fetch-listed-document.ts";
import { pickChangedBatch } from "../pick-changed-batch.ts";
import { readResponseShape } from "../read-response-shape.ts";
import { CVE_ID_PATTERN, parseSourceDate } from "../read-source-fields.ts";

/**
 * MSRC: Microsoft's security updates as CVRF documents, one a month, from the
 * Security Update Guide API. No key.
 *
 *   GET https://api.msrc.microsoft.com/cvrf/v3.0/updates      (the list)
 *   GET https://api.msrc.microsoft.com/cvrf/v3.0/cvrf/<ID>    (one month)
 *
 * Each Sync reads the list, then only the months whose `CurrentReleaseDate`
 * is after the cursor, oldest first, at most `MAX_MSRC_DOCUMENTS_PER_SYNC`.
 * MSRC re-releases old months often, and a month can be 25 MB, so the rest
 * waits for the next Sync. The first Sync goes back `MSRC_FIRST_SYNC_DAYS`.
 *
 * Each CVE of a month becomes one Source Record, `<month ID>/<CVE>`, with the
 * vulnerability as published and the affected products (status "Known
 * Affected") with their names and CPEs. MSRC's `FullProductName` entries now
 * carry CPEs, so Products match by CPE. Non-CVE entries (`ADV...`)
 * have no Alias to merge by and are left out. Document URLs are built here
 * from the month ID, never taken from the list.
 */

export const MSRC_SOURCE_ID = "msrc";
const MSRC_HOST = "api.msrc.microsoft.com";
export const MSRC_UPDATES_URL = `https://${MSRC_HOST}/cvrf/v3.0/updates`;
export const MSRC_FIRST_SYNC_DAYS = 90;
export const MAX_MSRC_DOCUMENTS_PER_SYNC = 8;
/** CVRF's status type for "Known Affected". */
const KNOWN_AFFECTED = 3;

export function msrcDocumentUrl(id: string): string {
  return `https://${MSRC_HOST}/cvrf/v3.0/cvrf/${encodeURIComponent(id)}`;
}

const monthIdSchema = z.string().regex(/^[A-Za-z0-9-]{1,30}$/);

const updatesSchema = z.looseObject({ value: z.array(z.unknown()).max(5_000) });

const updateSchema = z.looseObject({ ID: monthIdSchema, CurrentReleaseDate: z.string().max(50) });

const documentSchema = z.looseObject({
  ProductTree: z.looseObject({ FullProductName: z.array(z.unknown()).max(50_000) }),
  Vulnerability: z.array(z.unknown()).max(50_000),
});

/** Parsed one by one, so one odd product does not lose the whole month. */
const productSchema = z.looseObject({
  ProductID: z.string().max(200),
  Value: z.string().max(1_000),
  CPE: z.string().max(500).nullish().catch(undefined),
});

const vulnerabilityIdSchema = z.looseObject({
  CVE: z.string().regex(CVE_ID_PATTERN),
  ProductStatuses: z
    .array(z.looseObject({ Type: z.number(), ProductID: z.array(z.string().max(200)).max(50_000) }))
    .max(20)
    .catch([]),
});

const cursorSchema = z.object({ releasedSince: z.iso.datetime() });

export interface MsrcProduct {
  readonly productId: string;
  readonly name: string;
  readonly cpe?: string;
}

/** What an MSRC Source Record stores: one CVE of one month. */
export interface MsrcRecordPayload {
  readonly documentId: string;
  readonly vulnerability: unknown;
  readonly products: readonly MsrcProduct[];
}

/** One payload per CVE of a CVRF month; null when the document is not of the expected shape. */
export function readMsrcDocument(documentId: string, json: unknown): MsrcRecordPayload[] | null {
  const parsed = documentSchema.safeParse(json);
  if (!parsed.success) return null;
  const products = new Map<string, MsrcProduct>();
  for (const value of parsed.data.ProductTree.FullProductName) {
    const product = productSchema.safeParse(value);
    if (!product.success) continue;
    const p = product.data;
    products.set(p.ProductID, {
      productId: p.ProductID,
      name: p.Value,
      ...(p.CPE ? { cpe: p.CPE } : {}),
    });
  }
  const records: MsrcRecordPayload[] = [];
  const seen = new Set<string>();
  for (const vulnerability of parsed.data.Vulnerability) {
    const ids = vulnerabilityIdSchema.safeParse(vulnerability);
    if (!ids.success || seen.has(ids.data.CVE)) continue;
    seen.add(ids.data.CVE);
    const affected = new Set(
      ids.data.ProductStatuses.filter((s) => s.Type === KNOWN_AFFECTED).flatMap((s) => s.ProductID),
    );
    records.push({
      documentId,
      vulnerability,
      products: [...affected].flatMap((id) => {
        const product = products.get(id);
        return product === undefined ? [] : [product];
      }),
    });
  }
  return records;
}

export const msrcSource: Source = {
  id: MSRC_SOURCE_ID,
  route: "aggregator",
  key: "none",
  rateLimit: { requests: 1, perSeconds: 1 },
  allowedHosts: [MSRC_HOST],
  matchesOn: ["cpe"],
  coverageCpeVendors: ["microsoft"],
  // One month's document is about 25 MB and growing.
  maxResponseBytes: 96 * 1024 * 1024,
  timeoutMs: 180_000,
  syncIntervalMinutes: 180,
  attribution: {
    name: "Microsoft Security Response Center (MSRC)",
    homepage: "https://msrc.microsoft.com/update-guide",
    termsUrl: "https://www.microsoft.com/en-us/legal/terms-of-use",
  },
  terms: {
    credit: "Security update data from the Microsoft Security Response Center.",
    store: "full",
    display: "full",
    redistribute: "unknown",
    commercial: "unknown",
    logos: "not-allowed",
    reviewedAt: "2026-12-24",
    review: "needs-review",
    caveats:
      "No terms specific to the Security Update Guide API were found. Microsoft's general Terms of Use limit its services to personal, non-commercial use unless otherwise specified, so commercial use and redistribution are not confirmed.",
  },
  async *sync({ cursor, request, now, note = () => {}, recordSkip = () => {} }) {
    const saved = cursorSchema.safeParse(cursor);
    const since = saved.success
      ? new Date(saved.data.releasedSince)
      : daysBefore(now, MSRC_FIRST_SYNC_DAYS);
    const list = readResponseShape(
      await request.fetch(MSRC_UPDATES_URL, { headers: { accept: "application/json" } }),
      updatesSchema,
      "MSRC's list of security updates",
    );
    const months: { id: string; released: Date }[] = [];
    for (const value of list.value) {
      const month = updateSchema.safeParse(value);
      const released = month.success ? parseSourceDate(month.data.CurrentReleaseDate) : null;
      if (month.success && released !== null) months.push({ id: month.data.ID, released });
    }
    const badMonths = list.value.length - months.length;
    if (badMonths > 0)
      note(`left out ${badMonths} update list entries without a usable ID or date`);
    const { picked, newest } = pickChangedBatch(months, (m) => m.released, since, {
      max: MAX_MSRC_DOCUMENTS_PER_SYNC,
      includeSince: false,
      now,
    });
    for (const month of picked) {
      const doc = await fetchListedDocument(request, msrcDocumentUrl(month.id));
      const records = doc.kind === "json" ? readMsrcDocument(month.id, doc.json) : null;
      if (records === null) {
        recordSkip({
          kind: "skipped-record",
          key: month.id,
          reason: doc.kind === "skip" ? doc.reason : "invalid",
        });
        continue;
      }
      for (const payload of records) {
        const cve = (payload.vulnerability as { CVE: string }).CVE;
        const draft = {
          sourceId: MSRC_SOURCE_ID,
          externalId: `${month.id}/${cve}`,
          payload,
          modifiedAt: null,
        };
        if (!isStorableSourceRecord(draft, MSRC_SOURCE_ID)) {
          recordSkip({ kind: "skipped-record", key: draft.externalId, reason: "too-large" });
          continue;
        }
        yield draft;
      }
    }
    if (picked.length > 0) note(`read ${picked.length} MSRC months`);
    const next: SyncCursor = { releasedSince: newest.toISOString() };
    return next;
  },
};
