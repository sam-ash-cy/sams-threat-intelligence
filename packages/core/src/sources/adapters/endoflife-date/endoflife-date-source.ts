import { z } from "zod";
import type { Source, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";

/**
 * endoflife.date (ADR-0045): release cycles, latest versions and support dates.
 *
 *   GET https://endoflife.date/api/v1/products/full
 *
 * One bulk request for every product (about 3 MiB), conditional, so an
 * unchanged file costs a 304. One Source Record per product, all of them, so a
 * new `endoflife-date` Identifier needs no new download. The runner rebuilds
 * `product_lifecycles` and `product_releases` from the records (`builds`).
 * Only dates, versions and links are kept: no descriptions (ADR-0045).
 */

export const ENDOFLIFE_DATE_SOURCE_ID = "endoflife-date";
export const ENDOFLIFE_DATE_HOST = "endoflife.date";
export const ENDOFLIFE_DATE_URL = `https://${ENDOFLIFE_DATE_HOST}/api/v1/products/full`;

/** More bad products than this means the format changed, not that one is broken. */
export const MAX_ENDOFLIFE_BAD_PRODUCTS = 20;

const version = z.string().min(1).max(100);
const day = z.iso.date().nullish();
/** A link we would not show is dropped, not a reason to drop the product. */
const link = z
  .url({ protocol: /^https?$/ })
  .max(1000)
  .nullable()
  .catch(null);

const releaseSchema = z.object({
  name: version,
  releaseDate: day,
  isLts: z.boolean(),
  isEoas: z.boolean().nullish(),
  eoasFrom: day,
  isEol: z.boolean(),
  eolFrom: day,
  // Some cycles (PAN-OS) name no latest version: an empty string.
  latest: z.object({ name: z.string().max(100), date: day, link: link.optional() }).nullish(),
});

const productSchema = z.object({
  name: z
    .string()
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  releases: z.array(releaseSchema).max(1000),
});

const fileSchema = z.object({ result: z.array(z.unknown()) });

/** `yes` (ended), `no` (not ended), a date, or null when the Source does not track it. */
const endedOrDate = z.union([z.enum(["yes", "no"]), z.iso.date()]).nullable();

/** What one Source Record holds: one product's cycles, in our words. */
export const endoflifeProductSchema = z.object({
  cycles: z.array(
    z.object({
      cycle: z.string(),
      releasedOn: z.iso.date().nullable(),
      latestVersion: z.string().nullable(),
      latestOn: z.iso.date().nullable(),
      latestUrl: z.string().nullable(),
      supportUntil: endedOrDate,
      eol: endedOrDate,
      lts: z.boolean(),
    }),
  ),
});
export type EndoflifeProduct = z.output<typeof endoflifeProductSchema>;

/** The date it ends when the Source gives one, else whether it has ended. */
function endOf(date: string | null | undefined, ended: boolean | null | undefined): string | null {
  if (date) return date;
  if (ended === null || ended === undefined) return null;
  return ended ? "yes" : "no";
}

export const endoflifeDateSource: Source = {
  id: ENDOFLIFE_DATE_SOURCE_ID,
  route: "aggregator",
  key: "none",
  // One request a Sync; this only guards against a runaway.
  rateLimit: { requests: 1, perSeconds: 10 },
  allowedHosts: [ENDOFLIFE_DATE_HOST],
  syncIntervalMinutes: 24 * 60,
  builds: "lifecycles",
  matchesOn: ["endoflife-date"],
  attribution: {
    name: "endoflife.date",
    homepage: "https://endoflife.date/",
    termsUrl: "https://github.com/endoflife-date/endoflife.date/blob/master/LICENSE",
    licence: "MIT",
    notice:
      "Release and support dates from endoflife.date, Copyright 2020 endoflife.date contributors, MIT License.",
  },
  terms: {
    credit: "Release cycles and support dates from endoflife.date.",
    store: "metadata-only",
    display: "full",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-24",
    review: "reviewed",
    caveats:
      "The project is MIT licensed. Its product descriptions come from Wikipedia (CC BY-SA) and are not stored.",
  },
  async *sync({ request, recordSkip }) {
    const response = await request.fetch(ENDOFLIFE_DATE_URL, { conditional: true });
    if (response.notModified) return undefined;
    const invalid = () =>
      new SourceFetchError(
        "invalid-response",
        `Response from ${describeUrlForErrors(response.url)} is not endoflife.date's product list`,
      );

    let body: unknown;
    try {
      body = response.json();
    } catch {
      throw invalid();
    }
    const file = fileSchema.safeParse(body);
    if (!file.success) throw invalid();

    let stored = 0;
    let bad = 0;
    for (const [index, raw] of file.data.result.entries()) {
      const product = productSchema.safeParse(raw);
      if (!product.success) {
        bad += 1;
        if (bad > MAX_ENDOFLIFE_BAD_PRODUCTS) throw invalid();
        recordSkip?.({ kind: "skipped-record", key: `item-${index}`, reason: "bad-product" });
        continue;
      }
      stored += 1;
      const payload: EndoflifeProduct = {
        cycles: product.data.releases.map((r) => ({
          cycle: r.name,
          releasedOn: r.releaseDate ?? null,
          latestVersion: r.latest?.name || null,
          latestOn: r.latest?.date ?? null,
          latestUrl: r.latest?.link ?? null,
          supportUntil: endOf(r.eoasFrom, r.isEoas),
          eol: endOf(r.eolFrom, r.isEol),
          lts: r.isLts,
        })),
      };
      yield {
        sourceId: ENDOFLIFE_DATE_SOURCE_ID,
        externalId: product.data.name,
        payload,
        modifiedAt: null,
      };
    }
    if (stored === 0) throw invalid();
    const next: SyncCursor = { products: stored };
    return next;
  },
};
