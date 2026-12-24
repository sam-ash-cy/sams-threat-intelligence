import { z } from "zod";
import { isStorableSourceRecord } from "../../check-source-record-draft.ts";
import type { Source, SourceAttribution, SyncCursor } from "../../source.ts";
import type { SourceTerms } from "../../source-terms.ts";
import { fetchListedDocument } from "../fetch-listed-document.ts";
import { pickChangedBatch } from "../pick-changed-batch.ts";
import { readResponseShape } from "../read-response-shape.ts";
import { parseSourceDate } from "../read-source-fields.ts";
import { readCsafDocument } from "./read-csaf-document.ts";

/**
 * One generic CSAF 2.0 Source adapter, one Source per provider (ADR-0046).
 * A provider is configured in code with its ROLIE feed (named in its
 * `provider-metadata.json`), its allowed hosts and its terms (ADR-0043).
 *
 * Each Sync reads the feed, then fetches only the documents updated since
 * the cursor, oldest first, at most `MAX_CSAF_DOCUMENTS_PER_SYNC` new ones;
 * the next Sync carries on from there. The first Sync goes back
 * `CSAF_FIRST_SYNC_DAYS` (ADR-0025: a large backlog starts from a recent
 * window). Each CVE of a document becomes one Source Record,
 * `<tracking ID>/<CVE>`, merged by Alias.
 *
 * Documents are untrusted: feed entries pointing outside the provider's
 * hosts and URL prefix, documents that fail validation, are not TLP:WHITE/CLEAR, or are missing
 * are recorded as skipped, and the Sync goes on. Signatures are not checked
 * yet; documents come only over HTTPS from the provider's own hosts.
 */

export const CSAF_FIRST_SYNC_DAYS = 90;
export const MAX_CSAF_DOCUMENTS_PER_SYNC = 200;
/** The largest feed or document read: CISA's ICS feed is about 5 MB. */
const CSAF_MAX_RESPONSE_BYTES = 32 * 1024 * 1024;

export interface CsafProvider {
  readonly id: string;
  /** The provider's `provider-metadata.json`, for reference; the Sync reads `feedUrl`. */
  readonly providerMetadataUrl: string;
  /** The TLP:WHITE ROLIE feed listed in the provider metadata. */
  readonly feedUrl: string;
  readonly allowedHosts: readonly string[];
  /** Document links must start with this, e.g. one repository on a shared host. */
  readonly documentUrlPrefix: string;
  /** See `Source.coverageCpeVendors`: a vendor's own PSIRT covers only its own Products. */
  readonly coverageCpeVendors?: readonly string[];
  readonly attribution: SourceAttribution;
  readonly terms: SourceTerms;
}

const feedSchema = z.looseObject({
  feed: z.looseObject({ entry: z.array(z.unknown()).max(100_000) }),
});

const feedEntrySchema = z.looseObject({
  id: z.string().regex(/^[\w.:/-]{1,200}$/),
  updated: z.string().max(50),
  link: z.array(z.looseObject({ rel: z.string().max(50), href: z.string().max(2_000) })).max(20),
});

const cursorSchema = z.object({ updatedSince: z.iso.datetime() });

interface FeedEntry {
  readonly id: string;
  readonly updated: Date;
  readonly url: string;
}

/** The entry's document URL, when it is HTTPS on one of the provider's hosts, under its prefix. */
function documentUrl(
  links: readonly { rel: string; href: string }[],
  provider: CsafProvider,
): string | null {
  const href = links.find((l) => l.rel === "self")?.href;
  if (href === undefined || !URL.canParse(href)) return null;
  // The parsed href, so "/../" cannot climb out of the prefix.
  const url = new URL(href);
  return url.protocol === "https:" &&
    provider.allowedHosts.includes(url.hostname) &&
    url.href.startsWith(provider.documentUrlPrefix)
    ? url.href
    : null;
}

export function createCsafSource(provider: CsafProvider): Source {
  return {
    id: provider.id,
    route: "aggregator",
    key: "none",
    rateLimit: { requests: 1, perSeconds: 1 },
    allowedHosts: provider.allowedHosts,
    attribution: provider.attribution,
    terms: provider.terms,
    // Products are matched only by CPEs and purls the document gives; bare names give no Match.
    matchesOn: ["cpe", "package"],
    ...(provider.coverageCpeVendors === undefined
      ? {}
      : { coverageCpeVendors: provider.coverageCpeVendors }),
    maxResponseBytes: CSAF_MAX_RESPONSE_BYTES,
    timeoutMs: 120_000,
    syncIntervalMinutes: 360,
    async *sync({ cursor, request, now, note = () => {}, recordSkip = () => {} }) {
      const saved = cursorSchema.safeParse(cursor);
      const since = saved.success
        ? new Date(saved.data.updatedSince)
        : new Date(now.getTime() - CSAF_FIRST_SYNC_DAYS * 86_400_000);
      const response = await request.fetch(provider.feedUrl, {
        headers: { accept: "application/json" },
      });
      const feed = readResponseShape(response, feedSchema, "a CSAF ROLIE feed");
      const entries: FeedEntry[] = [];
      let badEntries = 0;
      for (const value of feed.feed.entry) {
        const entry = feedEntrySchema.safeParse(value);
        const updated = entry.success ? parseSourceDate(entry.data.updated) : null;
        const url = entry.success ? documentUrl(entry.data.link, provider) : null;
        if (!entry.success || updated === null || url === null) {
          badEntries += 1;
          continue;
        }
        entries.push({ id: entry.data.id, updated, url });
      }
      if (badEntries > 0)
        note(`left out ${badEntries} feed entries without a usable ID, date or link`);
      // Some providers write dates without a time, so the last day is read again.
      const { picked, newest } = pickChangedBatch(entries, (e) => e.updated, since, {
        max: MAX_CSAF_DOCUMENTS_PER_SYNC,
        includeSince: true,
        now,
      });
      for (const entry of picked) {
        const doc = await fetchListedDocument(request, entry.url);
        if (doc.kind === "skip") {
          recordSkip({ kind: "skipped-record", key: entry.id, reason: doc.reason });
          continue;
        }
        const reading = readCsafDocument(doc.json);
        if (reading.kind !== "records") {
          recordSkip({ kind: "skipped-record", key: entry.id, reason: reading.kind });
          continue;
        }
        for (const payload of reading.records) {
          const cve = (payload.vulnerability as { cve: string }).cve;
          const draft = {
            sourceId: provider.id,
            externalId: `${reading.trackingId}/${cve}`,
            payload,
            modifiedAt: parseSourceDate(payload.document.currentReleaseDate),
          };
          if (!isStorableSourceRecord(draft, provider.id)) {
            recordSkip({ kind: "skipped-record", key: draft.externalId, reason: "too-large" });
            continue;
          }
          yield draft;
        }
      }
      if (picked.length > 0) note(`read ${picked.length} CSAF documents`);
      const next: SyncCursor = { updatedSince: newest.toISOString() };
      return next;
    },
  };
}

/** Siemens ProductCERT: `https://cert-portal.siemens.com/productcert/csaf/provider-metadata.json`. */
export const siemensCsafSource = createCsafSource({
  id: "csaf-siemens",
  providerMetadataUrl: "https://cert-portal.siemens.com/productcert/csaf/provider-metadata.json",
  feedUrl: "https://cert-portal.siemens.com/productcert/csaf/ssa-feed-tlp-white.json",
  allowedHosts: ["cert-portal.siemens.com"],
  documentUrlPrefix: "https://cert-portal.siemens.com/productcert/csaf/",
  coverageCpeVendors: ["siemens"],
  attribution: {
    name: "Siemens ProductCERT",
    homepage: "https://cert-portal.siemens.com/productcert/",
    termsUrl: "https://www.siemens.com/productcert/terms-of-use",
    notice: "Siemens Security Advisories, linked to the original on the Siemens website.",
  },
  terms: {
    credit: "Security advisories from Siemens ProductCERT.",
    store: "full",
    display: "full",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-24",
    review: "needs-review",
    caveats:
      "Siemens allows use, modification and redistribution, commercial use included, but only to inform one's own organisation, affiliates or customers, and every copy must link to the original. Whether a public site meets that purpose is not confirmed.",
  },
});

/** CISA's ICS (OT) advisories: `https://www.cisa.gov/sites/default/files/csaf/provider-metadata.json`. */
export const cisaIcsCsafSource = createCsafSource({
  id: "csaf-cisa-ics",
  providerMetadataUrl: "https://www.cisa.gov/sites/default/files/csaf/provider-metadata.json",
  feedUrl:
    "https://raw.githubusercontent.com/cisagov/CSAF/develop/csaf_files/OT/white/cisa-csaf-ot-feed-tlp-white.json",
  allowedHosts: ["raw.githubusercontent.com"],
  // raw.githubusercontent.com serves every public repository: only CISA's is trusted.
  documentUrlPrefix: "https://raw.githubusercontent.com/cisagov/CSAF/",
  // CISA republishes many ICS vendors' advisories; which vendors it covers is not a fixed list,
  // so Coverage lists it for no Product rather than for every Product with a CPE.
  coverageCpeVendors: [],
  attribution: {
    name: "CISA ICS Advisories",
    homepage: "https://www.cisa.gov/news-events/cybersecurity-advisories",
    termsUrl: "https://www.cisa.gov/notification",
    notice: "CISA does not endorse any commercial product or service.",
  },
  terms: {
    credit: "Industrial control system advisories from CISA.",
    store: "full",
    display: "full",
    redistribute: "unknown",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-24",
    review: "needs-review",
    caveats:
      "CISA's own content is TLP:CLEAR and may be shared, subject to copyright. Some advisories are verbatim republications of a vendor's advisory, whose text stays the vendor's. CISA's name and logo must not imply endorsement.",
  },
});
