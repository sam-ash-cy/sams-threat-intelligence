import { z } from "zod";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import { isStorableSourceRecord } from "../../check-source-record-draft.ts";
import type { Source, SourceSyncInput, SyncCursor } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import { JsonStreamError, readJsonObjectEntries } from "./read-json-object-entries.ts";

/**
 * Wordfence Intelligence v3, the keyed Route (ADR-0006, ADR-0010): the best
 * data on WordPress plugins, themes and core. It needs a free key, read from
 * `WORDFENCE_API_KEY` and sent by the fetch layer as `Authorization: Bearer`.
 * Without a key the runner skips it and marks it "needs-key".
 *
 *   GET https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production
 *
 * The production feed is one JSON object of every vulnerability, keyed by its
 * UUID, and it is large (over 100 MB in late 2025), so this Source runs once a
 * day, reads the feed as a stream one record at a time (memory stays flat),
 * stops past `WORDFENCE_MAX_RESPONSE_BYTES`, and asks with ETag /
 * Last-Modified so an unchanged feed costs one small 304.
 *
 * Bulk (ADR-0018, ADR-0037): it keeps every record in the feed, whichever
 * Product it affects; matching links records to Products later from the
 * stored payloads (ADR-0005). A cursor from the filtered testing phase makes
 * the first bulk Sync ask without ETag, so it reads the whole feed once.
 * A record that does not have the expected shape is skipped, so one odd
 * entry never blocks every WordPress Product.
 */

export const WORDFENCE_SOURCE_ID = "wordfence";
export const WORDFENCE_HOST = "www.wordfence.com";
export const WORDFENCE_PRODUCTION_FEED_URL = `https://${WORDFENCE_HOST}/api/intelligence/v3/vulnerabilities/production`;
/**
 * Not a memory limit any more (the feed is streamed): it only stops a runaway
 * download. About twice the feed's size in late 2025.
 */
export const WORDFENCE_MAX_RESPONSE_BYTES = 256 * 1024 * 1024;

/** One record is a few KB; anything this long is not a record. */
const MAX_RECORD_CHARACTERS = 4 * 1024 * 1024;

/**
 * The fields this Source reads. Everything else in the record is kept as
 * Wordfence sent it, because the stored Source Record is the raw item
 * (ADR-0007), including its `copyrights` notices (ADR-0014).
 */
const wordfenceSoftwareSchema = z.looseObject({
  type: z.string(),
  slug: z.string().nullish(),
});

const wordfenceVulnerabilitySchema = z.looseObject({
  id: z.string().min(1).max(200),
  title: z.string(),
  software: z.array(wordfenceSoftwareSchema),
  cve: z.string().nullish(),
  published: z.string().nullish(),
  updated: z.string().nullish(),
});

export type WordfenceVulnerability = z.infer<typeof wordfenceVulnerabilitySchema>;

/** Written once a Sync has read the whole, unfiltered feed. */
const FULL_FEED_CURSOR = { feed: "full" } as const;
const cursorSchema = z.object({ feed: z.literal("full") });

/** Wordfence writes "2026-12-01 14:05:09", in UTC. */
export function parseWordfenceDate(text: string | null | undefined): Date | null {
  if (text === null || text === undefined) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(text.trim());
  const date = match === null ? new Date(text) : new Date(`${match[1]}T${match[2]}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export const wordfenceSource: Source = {
  id: WORDFENCE_SOURCE_ID,
  route: "keyed",
  key: "required",
  keyPlacement: { header: "Authorization", scheme: "Bearer" },
  rateLimit: { requests: 2, perSeconds: 60 },
  allowedHosts: [WORDFENCE_HOST],
  maxResponseBytes: WORDFENCE_MAX_RESPONSE_BYTES,
  // 100+ MB in one response: give it time on an ordinary connection.
  timeoutMs: 10 * 60_000,
  syncIntervalMinutes: 24 * 60,
  // shortcut: leaves out the WordPress core CPE it also keeps; add a narrower rule if core needs it.
  matchesOn: ["wordpress-plugin", "wordpress-theme"],
  attribution: {
    name: "Wordfence Intelligence",
    homepage: "https://www.wordfence.com/threat-intel/",
    termsUrl: "https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/",
    recordUrl: (id) =>
      `https://www.wordfence.com/threat-intel/vulnerabilities/id/${encodeURIComponent(id)}`,
    // Each record carries its own copyright notices (`copyrights`), kept in the
    // stored payload. Re-read the terms before the public launch (ADR-0014).
    notice:
      "Vulnerability data from Wordfence Intelligence, copyright Defiant Inc., used under its licence.",
  },
  terms: {
    publisher: "Wordfence (Defiant Inc.)",
    homeUrl: "https://www.wordfence.com/threat-intel/",
    termsUrl: "https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/",
    licence: "custom",
    attribution: "Vulnerability data from Wordfence Intelligence.",
    notices: [
      "Vulnerability data from Wordfence Intelligence, copyright Defiant Inc., used under its licence.",
    ],
    store: "full",
    display: "excerpt",
    redistribute: "unknown",
    commercial: "unknown",
    logos: "not-allowed",
    reviewedAt: "2026-12-20",
    review: "needs-review",
    caveats:
      "Terms not yet confirmed: they must be re-read for display and attribution requirements before launch (ADR-0014). The key stays private (ADR-0010).",
  },
  sync: syncWordfence,
};

async function* syncWordfence({
  cursor,
  request,
  note = () => {},
  recordSkip = () => {},
}: SourceSyncInput): AsyncGenerator<SourceRecordDraft, SyncCursor | undefined, void> {
  const next: SyncCursor = FULL_FEED_CURSOR;
  // A first Sync, or one after the filtered testing phase: its ETag covers less than the whole feed.
  const readFullFeedBefore = cursorSchema.safeParse(cursor).success;

  const response = await request.fetch(WORDFENCE_PRODUCTION_FEED_URL, {
    conditional: true,
    // Not yet read in full: ask for the whole feed, but keep its new ETag.
    skipStoredValidators: !readFullFeedBefore,
    headers: { accept: "application/json" },
    stream: true,
    acceptStatuses: [200, ...(readFullFeedBefore ? [304] : []), 401, 403],
  });
  if (response.status === 401 || response.status === 403) {
    throw new SourceFetchError(
      "http-status",
      `Wordfence refused the API key (${response.status}); check WORDFENCE_API_KEY`,
      { status: response.status },
    );
  }
  if (response.status === 304) return next;

  let entries = 0;
  let unreadable = 0;
  let notStorable = 0;
  try {
    for await (const entry of readJsonObjectEntries(response.bodyChunks(), {
      maxEntryCharacters: MAX_RECORD_CHARACTERS,
    })) {
      entries += 1;
      // One odd record must not stop every other one: skip it, and fail only
      // when nothing at all has the expected shape (the API itself changed).
      if (entry.malformed) {
        unreadable += 1;
        continue;
      }
      const parsed = wordfenceVulnerabilitySchema.safeParse(entry.value);
      if (!parsed.success || parsed.data.id !== entry.key) {
        unreadable += 1;
        continue;
      }
      const vulnerability = parsed.data;
      const draft: SourceRecordDraft = {
        sourceId: WORDFENCE_SOURCE_ID,
        externalId: vulnerability.id,
        payload: entry.value,
        modifiedAt: parseWordfenceDate(vulnerability.updated ?? vulnerability.published),
      };
      // One record the runner would refuse (too large, a NUL) must not fail every Sync.
      if (!isStorableSourceRecord(draft, WORDFENCE_SOURCE_ID)) {
        notStorable += 1;
        recordSkip({ kind: "skipped-record", key: vulnerability.id, reason: "not-storable" });
        continue;
      }
      yield draft;
    }
  } catch (error) {
    if (error instanceof JsonStreamError) {
      throw new SourceFetchError("invalid-response", `Wordfence feed: ${error.message}`, {
        cause: error,
      });
    }
    throw error;
  } finally {
    // Stopped early (an error, or the runner stopped asking): end the download.
    await response.discardBody();
  }
  if (notStorable > 0) note(`left out ${notStorable} record(s) too large or not storable`);
  if (entries > 0 && unreadable === entries) {
    throw new SourceFetchError(
      "invalid-response",
      "No record in the Wordfence feed had the shape this Source expects",
    );
  }
  return next;
}
