import { z } from "zod";
import type { WatchAllKind } from "../../../domain/catalog.ts";
import type { Identifier } from "../../../domain/identifier.ts";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import type { Source, SourceSyncInput, SyncCursor } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import { stableHash } from "../product-feeds/parse-feed-xml.ts";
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
 * Testing phase (ADR-0013): it keeps only records for the WordPress plugins
 * and themes the Catalog lists by slug, plus WordPress core when the Catalog
 * has its CPE. A Category marked `watch-all: [wordpress-plugin]` (or
 * `wordpress-theme`) keeps every plugin (or theme) instead. It does not decide which Product a record belongs to; matching
 * does that later from the stored records (ADR-0005). The scale phase
 * (ADR-0018) can drop the filter. When the Catalog's filter changes, the next
 * Sync asks without ETag so a newly added plugin gets its history at once.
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

const WORDPRESS_CORE_CPE = "cpe:2.3:a:wordpress:wordpress";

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

const cursorSchema = z.object({ catalogKey: z.string() });

/**
 * What the Catalog wants from Wordfence: plugin and theme slugs, core or not,
 * and whether some Category asks for every plugin or every theme.
 */
export interface WordfenceCatalogFilter {
  readonly plugins: ReadonlySet<string>;
  readonly themes: ReadonlySet<string>;
  readonly core: boolean;
  readonly allPlugins: boolean;
  readonly allThemes: boolean;
}

export function wordfenceFilterFor(
  identifiers: readonly Identifier[],
  watchAll: readonly WatchAllKind[] = [],
): WordfenceCatalogFilter {
  const plugins = new Set<string>();
  const themes = new Set<string>();
  let core = false;
  for (const identifier of identifiers) {
    if (identifier.kind === "wordpress-plugin") plugins.add(identifier.slug.toLowerCase());
    if (identifier.kind === "wordpress-theme") themes.add(identifier.slug.toLowerCase());
    if (identifier.kind === "cpe" && identifier.cpe.toLowerCase().startsWith(WORDPRESS_CORE_CPE)) {
      core = true;
    }
  }
  return {
    plugins,
    themes,
    core,
    allPlugins: watchAll.includes("wordpress-plugin"),
    allThemes: watchAll.includes("wordpress-theme"),
  };
}

function isEmptyFilter(filter: WordfenceCatalogFilter): boolean {
  return (
    filter.plugins.size === 0 &&
    filter.themes.size === 0 &&
    !filter.core &&
    !filter.allPlugins &&
    !filter.allThemes
  );
}

/** A short key that changes whenever the filter does. */
export function wordfenceCatalogKey(filter: WordfenceCatalogFilter): string {
  const parts: unknown[] = [[...filter.plugins].sort(), [...filter.themes].sort(), filter.core];
  // Added only when set, so keys saved before `watch-all` existed stay valid.
  if (filter.allPlugins || filter.allThemes) parts.push(filter.allPlugins, filter.allThemes);
  return stableHash(JSON.stringify(parts));
}

export function isWantedByCatalog(
  vulnerability: WordfenceVulnerability,
  filter: WordfenceCatalogFilter,
): boolean {
  return vulnerability.software.some((software) => {
    const slug = (software.slug ?? "").toLowerCase();
    switch (software.type) {
      case "plugin":
        return filter.allPlugins || filter.plugins.has(slug);
      case "theme":
        return filter.allThemes || filter.themes.has(slug);
      case "core":
        return filter.core;
      default:
        return false;
    }
  });
}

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
  sync: syncWordfence,
};

async function* syncWordfence({
  cursor,
  identifiers,
  watchAll,
  request,
}: SourceSyncInput): AsyncGenerator<SourceRecordDraft, SyncCursor | undefined, void> {
  const filter = wordfenceFilterFor(identifiers, watchAll);
  const catalogKey = wordfenceCatalogKey(filter);
  const next: SyncCursor = { catalogKey };
  if (isEmptyFilter(filter)) {
    // Nothing in the Catalog for Wordfence to report on: don't download the feed.
    return next;
  }
  const previous = cursorSchema.safeParse(cursor);
  const catalogUnchanged = previous.success && previous.data.catalogKey === catalogKey;

  const response = await request.fetch(WORDFENCE_PRODUCTION_FEED_URL, {
    conditional: true,
    // After a Catalog change, ask for the whole feed, but keep its new ETag.
    skipStoredValidators: !catalogUnchanged,
    headers: { accept: "application/json" },
    stream: true,
    acceptStatuses: [200, ...(catalogUnchanged ? [304] : []), 401, 403],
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
      if (!isWantedByCatalog(vulnerability, filter)) continue;
      yield {
        sourceId: WORDFENCE_SOURCE_ID,
        externalId: vulnerability.id,
        payload: entry.value,
        modifiedAt: parseWordfenceDate(vulnerability.updated ?? vulnerability.published),
      };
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
  if (entries > 0 && unreadable === entries) {
    throw new SourceFetchError(
      "invalid-response",
      "No record in the Wordfence feed had the shape this Source expects",
    );
  }
  return next;
}
