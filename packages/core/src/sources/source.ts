import type { PublisherKind, WatchAllKind } from "../domain/catalog.ts";
import type { Identifier, IdentifierKind } from "../domain/identifier.ts";
import type { KeyRequirement, Route, SourceRecordDraft, SourceSkip } from "../domain/source.ts";
import type { ConditionalFetch } from "./conditional-fetch.ts";
import type { SourceTerms } from "./source-terms.ts";

/**
 * The one interface every Source adapter implements (ADR-0013).
 *
 * A Source only fetches and translates. It never decides which Product a record
 * belongs to, never talks to the database, and never sees its API key: the
 * shared runner owns throttling, retries, conditional requests, SSRF checks,
 * size limits, the key and saving the cursor. That keeps each adapter a small
 * translation that is tested against recorded responses.
 */

/** Where a Source's last successful Sync stopped. Any JSON value the Source chooses. */
export type SyncCursor = JsonValue;

export type JsonValue =
  string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/**
 * How to credit a Source and follow its terms (ADR-0014). Written in our own
 * code, never taken from Source data.
 */
export interface SourceAttribution {
  /** The name shown to Visitors, e.g. "OSV". */
  readonly name: string;
  /** The Source's home page. */
  readonly homepage: string;
  /** The Source's terms of use or licence page. */
  readonly termsUrl: string;
  /** Text the terms require us to show, such as NVD's "not endorsed" notice. */
  readonly notice?: string;
  /** The licence the data is published under, such as "CC BY 4.0". */
  readonly licence?: string;
  /** The licence's own page, for a licence that asks for a link to it (the UK's OGL). */
  readonly licenceUrl?: string;
  /** The page for one record on the Source's own site, from its external ID, if it has one. */
  readonly recordUrl?: (externalId: string) => string;
}

/** At most `requests` in any `perSeconds` window. */
export interface SourceRateLimit {
  readonly requests: number;
  readonly perSeconds: number;
}

/** How the runner adds the Source's API key to a request, without the adapter seeing it. */
export interface SourceKeyPlacement {
  /** The request header that carries the key, e.g. "apiKey" or "Authorization". */
  readonly header: string;
  /** Written before the key, e.g. "Bearer" gives "Bearer <key>". */
  readonly scheme?: string;
}

export interface SourceSyncInput {
  /** Where the last successful Sync stopped; null on the first Sync. */
  readonly cursor: SyncCursor | null;
  /** What the Catalog wants. Bulk Sources ignore it. */
  readonly identifiers: readonly Identifier[];
  /**
   * Identifier kinds some Catalog Category watches in full (ADR-0027): keep
   * every item of that kind, not only the listed ones. Missing means none.
   */
  readonly watchAll?: readonly WatchAllKind[];
  /** The shared, guarded fetch: rate limits, retries, ETag/Last-Modified, the key. */
  readonly request: ConditionalFetch;
  /** True when the runner has a key for this Source (an optional key may be missing). */
  readonly hasKey: boolean;
  /** The current time, from the runner's clock, so tests control it. */
  readonly now: Date;
  /**
   * Tells the operator about something the Sync left out, such as a day too
   * large to download. The runner logs it under the Source's ID; it is not
   * stored or shown publicly. Write it in the adapter's own words with values
   * the adapter checked, never upstream text (ADR-0022).
   */
  readonly note?: (message: string) => void;
  /**
   * Records something the Sync left out (a day not read, a record not
   * stored). The runner stores it in `source_skips`, so it can be queried and
   * reloaded later. Checked with `checkSourceSkip`.
   */
  readonly recordSkip?: (skip: SourceSkip) => void;
}

export interface Source {
  /** Stable ID, e.g. "osv", "nvd" or "feed:<url>". Stored in `sources.id`. */
  readonly id: string;
  readonly route: Route;
  readonly key: KeyRequirement;
  /** Where the key goes on each request; needed when `key` is not "none". */
  readonly keyPlacement?: SourceKeyPlacement;
  /** The most requests allowed in a window; the runner waits rather than exceed it. */
  readonly rateLimit: SourceRateLimit;
  /**
   * The limit when the runner has this Source's key, for an optional key that
   * raises it (NVD, GitHub; ADR-0025). Without it, `rateLimit` applies always.
   */
  readonly rateLimitWithKey?: SourceRateLimit;
  /** The only hosts this Source may fetch from, redirects included (ADR-0022). */
  readonly allowedHosts: readonly string[];
  readonly attribution: SourceAttribution;
  /** What its terms let us store, show and reuse (ADR-0043). */
  readonly terms: SourceTerms;
  /** A feed Source's publisher kind, from the Catalog, for its Bulletins' labels (ADR-0042). */
  readonly publisherKind?: PublisherKind;
  /**
   * The Identifier kinds this Source's records can match a Product by
   * (ADR-0005), for each Product's Coverage (ADR-0034). Missing means none:
   * a feed covers only its own Product, and CISA KEV only marks Advisories
   * Exploited.
   */
  readonly matchesOn?: readonly IdentifierKind[];
  /**
   * For a vendor's own Source (MSRC, a vendor's CSAF): it covers a Product
   * only through a CPE naming one of these CPE vendors, such as "microsoft".
   * Other Identifier kinds do not count. Missing means every Identifier of a
   * `matchesOn` kind counts. Coverage only (ADR-0034); matching is unchanged.
   */
  readonly coverageCpeVendors?: readonly string[];
  /**
   * The largest response this Source accepts, in bytes. Defaults to the
   * runner's limit (20 MiB). A Source that needs more says so here, and a
   * smaller one can ask for less (ADR-0022).
   */
  readonly maxResponseBytes?: number;
  /**
   * How long one request may take, body included, in milliseconds. Defaults
   * to the runner's 30 s. A Source with a large download says so here.
   */
  readonly timeoutMs?: number;
  /**
   * Set when the drafts are not Source Records (ADR-0044): EPSS scores
   * (`epssScoreSchema`), of which the runner keeps only the latest per CVE in
   * `epss_scores`, or CWE and CAPEC entries (`weaknessCatalogEntrySchema`),
   * kept in `cwe_entries` and `capec_entries`.
   */
  readonly stores?: "epss-scores" | "weakness-catalog";
  /**
   * Set when the Source's records are endoflife.date products: after a Sync the
   * runner rebuilds their lifecycle rows (ADR-0045). `threat-profiles`: the
   * records are ATT&CK or MISP galaxy data, and the runner rebuilds the threat
   * profiles and relations of both from them (ADR-0052).
   */
  readonly builds?: "lifecycles" | "threat-profiles";
  /** How often the schedule runs this Source. Defaults to the server's setting. */
  readonly syncIntervalMinutes?: number;
  /**
   * Fetches what changed since `cursor` and yields each item as a draft. The
   * generator's return value is the new cursor; return `undefined` to keep
   * the old one. The runner saves it only when the whole Sync succeeds.
   */
  sync(input: SourceSyncInput): AsyncGenerator<SourceRecordDraft, SyncCursor | undefined, void>;
}

/** The most any Source may ask for: one response is held in memory whole. */
export const MAX_SOURCE_RESPONSE_BYTES = 512 * 1024 * 1024;

/** The longest any one request may take: inside the 15-minute Sync lease. */
export const MAX_SOURCE_TIMEOUT_MS = 10 * 60_000;

/** One week. Timers longer than about 24.8 days overflow and fire at once. */
export const MAX_SYNC_INTERVAL_MINUTES = 10_080;

export class SourceDefinitionError extends Error {
  constructor(sourceId: string, problem: string) {
    super(`Source "${sourceId}" ${problem}`);
    this.name = "SourceDefinitionError";
  }
}

/** Checks the parts of a Source the type system cannot, before the runner trusts it. */
export function checkSourceDefinition(source: Source): void {
  const fail = (problem: string): never => {
    throw new SourceDefinitionError(source.id, problem);
  };
  if (!/^[a-z0-9][a-z0-9:._/-]*$/i.test(source.id)) fail("has an ID with unexpected characters");
  if (source.key !== "none" && source.keyPlacement === undefined) {
    fail("takes a key but does not say which header carries it");
  }
  const isPositive = ({ requests, perSeconds }: SourceRateLimit) =>
    Number.isInteger(requests) && requests > 0 && perSeconds > 0;
  if (!isPositive(source.rateLimit)) fail("needs a positive rate limit");
  if (source.rateLimitWithKey !== undefined) {
    if (source.key === "none") fail("has a rate limit for a key it does not take");
    if (!isPositive(source.rateLimitWithKey)) fail("needs a positive rate limit with its key");
  }
  if (source.allowedHosts.length === 0) fail("must list the hosts it may fetch from");
  for (const host of source.allowedHosts) {
    if (host !== host.toLowerCase() || host.includes("/") || !host.includes(".")) {
      fail(`lists "${host}", which is not a lower-case host name`);
    }
  }
  const maxBytes = source.maxResponseBytes;
  if (
    maxBytes !== undefined &&
    !(Number.isInteger(maxBytes) && maxBytes > 0 && maxBytes <= MAX_SOURCE_RESPONSE_BYTES)
  ) {
    fail(`needs a response size limit between 1 byte and ${MAX_SOURCE_RESPONSE_BYTES} bytes`);
  }
  const timeout = source.timeoutMs;
  if (timeout !== undefined && !(timeout >= 1_000 && timeout <= MAX_SOURCE_TIMEOUT_MS)) {
    fail(`needs a request timeout between 1 s and ${MAX_SOURCE_TIMEOUT_MS / 60_000} minutes`);
  }
  const interval = source.syncIntervalMinutes;
  if (interval !== undefined && !(interval >= 1 && interval <= MAX_SYNC_INTERVAL_MINUTES)) {
    fail(`must sync between once a minute and once a week (${MAX_SYNC_INTERVAL_MINUTES} minutes)`);
  }
}
