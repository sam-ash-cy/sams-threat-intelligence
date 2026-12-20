import { z } from "zod";
import type { Identifier } from "../../../domain/identifier.ts";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import { isStorableSourceRecord } from "../../check-source-record-draft.ts";
import type { ConditionalFetch } from "../../conditional-fetch.ts";
import type { Source, SourceSyncInput, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { readZipEntries, ZipFormatError, type ZipLimits } from "../cve-list/read-zip-entries.ts";
import { isFromBlockedUpstream } from "./osv-upstreams.ts";
import { readTextLines, TextLineError } from "./read-text-lines.ts";

/**
 * OSV (osv.dev), synced in bulk from its public data export (ADR-0018,
 * ADR-0037), for every ecosystem the Catalog names in a package Identifier.
 * Each ecosystem's folder in the export bucket holds:
 *
 *   - `modified_id.csv`: `<modified>,<id>` for every record, newest first.
 *   - `all.zip`: every record, one `<id>.json` per entry.
 *   - `<id>.json`: one record.
 *
 * Each Sync, per ecosystem:
 *
 *   1. Streams `modified_id.csv` only as far as the rows changed since the
 *      ecosystem's cursor, then stops reading.
 *   2. A new ecosystem reads `all.zip`. Otherwise each changed record is
 *      fetched on its own, oldest first, at most `MAX_RECORDS_ONE_BY_ONE`
 *      per Sync; a longer backlog carries on next Sync.
 *
 * Every record in the ecosystem is kept, whichever Product it affects; the
 * matcher links records to Products later by Identifier (ADR-0005, ADR-0013).
 * The cursor is `{ ecosystems: { <name>: <modified time to read from> } }`,
 * at the CSV's nanosecond precision and never after the Sync's `now`.
 *
 * Bad data is skipped and recorded, never fatal (ADR-0024): a row or record
 * that is not usable is a `skipped-record`, a zip that is too large or
 * unreadable a `gap` keyed by the ecosystem. An ecosystem that fails to
 * download keeps its cursor and is tried again next Sync; the Sync fails only
 * when every ecosystem failed.
 */

export const OSV_SOURCE_ID = "osv";
export const OSV_EXPORT_HOST = "osv-vulnerabilities.storage.googleapis.com";

/**
 * Records fetched one by one in one Sync, across ecosystems: about 5 minutes
 * at the rate limit, inside the Sync lease. A longer backlog carries on next Sync.
 */
export const MAX_RECORDS_ONE_BY_ONE = 3000;
/** Record fetches failing one after another: the export is down, so stop until next Sync. */
const MAX_FAILURES_IN_A_ROW = 3;
/** A listed record missing for less than this is asked again; after it, it is recorded and passed. */
const DAY_MS = 24 * 3_600_000;

/**
 * Buffered whole, since a zip is read from its end. PyPI's zip was 39 MB on
 * 20 December 2026; npm's (225 MB) uses ZIP64, which the reader refuses.
 */
export const OSV_MAX_RESPONSE_BYTES = 128 * 1024 * 1024;

const ZIP_LIMITS: ZipLimits = {
  maxEntries: 200_000,
  maxEntryBytes: 8 * 1024 * 1024,
  maxTotalBytes: 1024 * 1024 * 1024,
  oversizedEntries: "skip",
};

/** A `modified_id.csv` row is a date and an ID: anything this long is not one. */
const MAX_CSV_LINE_CHARACTERS = 300;

/** OSV IDs such as GHSA-7fh9-933g-885p, DRUPAL-CORE-2018-002 or PYSEC-2024-1. Others are refused. */
const OSV_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const ZIP_ENTRY_NAME = /^([A-Za-z0-9][A-Za-z0-9._:-]{0,199})\.json$/;

/**
 * The ecosystems OSV knows (osv-schema's list), keyed in lower case so a
 * Catalog may write `packagist` for `Packagist`. Anything else is not asked
 * for. The export has one folder per ecosystem, so a suffix after ":"
 * (`Debian:12`) reads the whole ecosystem's folder (`Debian`).
 */
const OSV_ECOSYSTEMS: ReadonlyMap<string, string> = new Map(
  [
    "AlmaLinux",
    "Alpine",
    "Android",
    "Bioconductor",
    "Bitnami",
    "Chainguard",
    "ConanCenter",
    "CRAN",
    "crates.io",
    "Debian",
    "GHC",
    "GitHub Actions",
    "Go",
    "Hackage",
    "Hex",
    "Linux",
    "Mageia",
    "Maven",
    "MinimOS",
    "npm",
    "NuGet",
    "openEuler",
    "openSUSE",
    "OSS-Fuzz",
    "Packagist",
    "Photon OS",
    "Pub",
    "PyPI",
    "Red Hat",
    "Rocky Linux",
    "RubyGems",
    "SUSE",
    "SwiftURL",
    "Ubuntu",
    "Wolfi",
  ].map((name) => [name.toLowerCase(), name]),
);

const osvId = z.string().regex(OSV_ID_PATTERN);
const isoDateTime = z.iso.datetime({ offset: true });
const vulnerabilitySchema = z.looseObject({ id: osvId, modified: isoDateTime });
const cursorSchema = z.object({ ecosystems: z.record(z.string(), isoDateTime) });

/** OSV's spelling of an ecosystem, or undefined for one OSV does not know. */
export function osvEcosystemName(ecosystem: string): string | undefined {
  const colon = ecosystem.indexOf(":");
  const base = colon === -1 ? ecosystem : ecosystem.slice(0, colon);
  const known = OSV_ECOSYSTEMS.get(base.toLowerCase());
  return known === undefined ? undefined : known + (colon === -1 ? "" : ecosystem.slice(colon));
}

/** A file in an ecosystem's export folder; the ecosystem is one OSV knows. */
export function osvExportUrl(ecosystem: string, file: string): string {
  return `https://${OSV_EXPORT_HOST}/${encodeURIComponent(ecosystem)}/${encodeURIComponent(file)}`;
}

export function osvRecordUrl(ecosystem: string, id: string): string {
  if (!OSV_ID_PATTERN.test(id)) throw new Error("Not an OSV ID");
  return osvExportUrl(ecosystem, `${id}.json`);
}

function invalidResponse(url: string, problem: string): SourceFetchError {
  return new SourceFetchError("invalid-response", `${describeUrlForErrors(url)} ${problem}`);
}

/**
 * The export folders to read: one per ecosystem named in a package
 * Identifier, suffix dropped. Ecosystems OSV does not know go to `unsupported`.
 */
function catalogEcosystems(
  identifiers: readonly Identifier[],
  unsupported: (ecosystem: string) => void,
): string[] {
  const folders = new Set<string>();
  for (const identifier of identifiers) {
    if (identifier.kind !== "package") continue;
    const name = osvEcosystemName(identifier.ecosystem);
    if (name === undefined) unsupported(identifier.ecosystem);
    else folders.add(name.split(":")[0] ?? name);
  }
  return [...folders].sort();
}

/**
 * A sortable key for an ISO date and time, to the nanosecond: OSV's CSV times
 * carry nanoseconds, which `Date` drops, and many records share a millisecond.
 */
export function osvTimeKey(iso: string): string {
  const subMilliseconds = /\.\d{3}(\d+)/.exec(iso)?.[1] ?? "";
  const ms = String(Date.parse(iso)).padStart(16, "0");
  return ms + subMilliseconds.padEnd(6, "0").slice(0, 6);
}

/** The later of two ISO times, but never after `now`, so one future-dated record cannot freeze a cursor. */
function laterButNotAfter(now: Date, a: string, b?: string): string {
  const later = b !== undefined && osvTimeKey(b) > osvTimeKey(a) ? b : a;
  return osvTimeKey(later) > osvTimeKey(now.toISOString()) ? now.toISOString() : later;
}

interface CsvRow {
  readonly id: string;
  readonly modified: string;
}

interface ChangedRows {
  /** The CSV's first row's time, the newest change; undefined for an empty CSV. */
  readonly newest: string | undefined;
  /** Rows changed at or after `since`, oldest first. */
  readonly rows: readonly CsvRow[];
  readonly unreadableRows: number;
}

/**
 * Reads `modified_id.csv` from the top as far as the rows changed at or after
 * `since` (the row at `since` is read again), then stops the download. With
 * no `since`, reads only the first row. Null when the ecosystem has no folder.
 */
async function changedRows(
  request: ConditionalFetch,
  ecosystem: string,
  since: string | undefined,
): Promise<ChangedRows | null> {
  const url = osvExportUrl(ecosystem, "modified_id.csv");
  const response = await request.fetch(url, { stream: true, acceptStatuses: [200, 404] });
  if (response.status === 404) return null;
  const sinceKey = since === undefined ? undefined : osvTimeKey(since);
  let newest: string | undefined;
  const rows: CsvRow[] = [];
  let unreadableRows = 0;
  try {
    for await (const line of readTextLines(response.bodyChunks(), MAX_CSV_LINE_CHARACTERS)) {
      if (line.trim() === "") continue;
      const [modified = "", id = "", ...rest] = line.trim().split(",");
      if (rest.length > 0 || !OSV_ID_PATTERN.test(id) || !isoDateTime.safeParse(modified).success) {
        unreadableRows += 1;
        continue;
      }
      newest ??= modified;
      if (sinceKey === undefined || osvTimeKey(modified) < sinceKey) break;
      rows.push({ id, modified });
    }
  } catch (error) {
    if (error instanceof TextLineError) throw invalidResponse(url, error.message.toLowerCase());
    throw error;
  } finally {
    await response.discardBody();
  }
  return { newest, rows: rows.reverse(), unreadableRows };
}

type SkipReason =
  | "non-commercial-upstream"
  | "not-served"
  | "not-storable"
  | "too-large"
  | "unreadable"
  | "fetch-failed";

interface EcosystemContext {
  readonly request: ConditionalFetch;
  readonly now: Date;
  /** Records fetched one by one this Sync, across ecosystems; shared, so one Sync stays short. */
  readonly budget: { left: number };
  readonly skip: (id: string, reason: SkipReason) => void;
  readonly gap: (reason: "zip-too-large" | "zip-unreadable") => void;
}

/** A draft from one record's JSON, or the reason it cannot be stored. */
function draftFromRecord(value: unknown, expectedId: string): SourceRecordDraft | SkipReason {
  const parsed = vulnerabilitySchema.safeParse(value);
  // Its ID must be the one asked for, so one record cannot overwrite another.
  if (!parsed.success || parsed.data.id !== expectedId) return "unreadable";
  // Not stored while the site may be commercial (ADR-0043).
  if (isFromBlockedUpstream(parsed.data.id)) return "non-commercial-upstream";
  const draft: SourceRecordDraft = {
    sourceId: OSV_SOURCE_ID,
    externalId: parsed.data.id,
    payload: value,
    modifiedAt: new Date(parsed.data.modified),
  };
  // One record the runner would refuse (too large, a NUL) must not fail every Sync.
  return isStorableSourceRecord(draft, OSV_SOURCE_ID) ? draft : "not-storable";
}

/** One listed record: its draft, "missing" (404, or older than its row), or why it was left out. */
async function fetchRecord(
  request: ConditionalFetch,
  ecosystem: string,
  row: CsvRow,
): Promise<SourceRecordDraft | SkipReason | "missing"> {
  const response = await request.fetch(osvRecordUrl(ecosystem, row.id), {
    acceptStatuses: [200, 404],
  });
  if (response.status === 404) return "missing";
  let value: unknown;
  try {
    value = response.json();
  } catch {
    value = undefined;
  }
  const draft = draftFromRecord(value, row.id);
  if (typeof draft === "string") return draft;
  // An older copy than the CSV lists (a cache, a late upload) must not overwrite a newer one.
  const modified = (value as { modified: string }).modified;
  return osvTimeKey(modified) < osvTimeKey(row.modified) ? "missing" : draft;
}

/**
 * Fetches each changed row's record, oldest first, within the Sync's budget.
 * Returns where the next Sync starts: the first row not done (budget spent,
 * or three fetches failing in a row), or a recent row whose record is not
 * served yet. A missing record older than a day, or one that fails alone, is
 * recorded and passed, so one bad record never holds an ecosystem back.
 */
async function* recordsOneByOne(
  ecosystem: string,
  rows: readonly CsvRow[],
  { request, now, budget, skip }: EcosystemContext,
): AsyncGenerator<SourceRecordDraft, string | undefined, void> {
  const recent = osvTimeKey(new Date(now.getTime() - DAY_MS).toISOString());
  let restartAt: string | undefined;
  const retryFrom = (row: CsvRow) => {
    if (restartAt === undefined || osvTimeKey(row.modified) < osvTimeKey(restartAt)) {
      restartAt = row.modified;
    }
  };
  let failedInARow: CsvRow[] = [];
  let answered = 0;
  for (const row of rows) {
    // Not downloaded, and not counted against the budget or the failure run.
    if (isFromBlockedUpstream(row.id)) {
      skip(row.id, "non-commercial-upstream");
      continue;
    }
    if (budget.left <= 0) {
      retryFrom(row);
      break;
    }
    budget.left -= 1;
    let result: Awaited<ReturnType<typeof fetchRecord>>;
    try {
      result = await fetchRecord(request, ecosystem, row);
    } catch (error) {
      if (!(error instanceof SourceFetchError)) throw error;
      failedInARow.push(row);
      if (failedInARow.length < MAX_FAILURES_IN_A_ROW && error.failure !== "rate-limited") {
        result = "fetch-failed";
      } else {
        if (answered === 0) throw error; // the export never answered: the ecosystem failed
        for (const failed of failedInARow) retryFrom(failed);
        break;
      }
    }
    if (result !== "fetch-failed") {
      failedInARow = [];
      answered += 1;
    }
    if (result === "missing" || result === "fetch-failed") {
      if (osvTimeKey(row.modified) >= recent) retryFrom(row);
      else skip(row.id, result === "missing" ? "not-served" : result);
    } else if (typeof result === "string") skip(row.id, result);
    else yield result;
  }
  return restartAt;
}

const entryDecoder = new TextDecoder("utf-8", { fatal: true });

/**
 * Every record in the ecosystem's `all.zip`. Returns the newest modified time
 * read, or undefined when the zip was refused (a gap is recorded).
 */
async function* recordsInZip(
  ecosystem: string,
  { request, skip, gap }: EcosystemContext,
): AsyncGenerator<SourceRecordDraft, string | undefined, void> {
  const url = osvExportUrl(ecosystem, "all.zip");
  let zip: Uint8Array;
  try {
    const response = await request.fetch(url);
    if (response.bytes === undefined) throw invalidResponse(url, "gave no binary body");
    zip = response.bytes();
  } catch (error) {
    if (!(error instanceof SourceFetchError && error.failure === "too-large")) throw error;
    gap("zip-too-large");
    return undefined;
  }
  let newest: string | undefined;
  try {
    for await (const entry of readZipEntries(zip, ZIP_LIMITS)) {
      const id = ZIP_ENTRY_NAME.exec(entry.name)?.[1];
      if (id === undefined) continue; // not a record
      if (entry.bytes === null) {
        skip(id, "too-large");
        continue;
      }
      let value: unknown;
      try {
        value = JSON.parse(entryDecoder.decode(entry.bytes));
      } catch {
        value = undefined;
      }
      const draft = draftFromRecord(value, id);
      if (typeof draft === "string") {
        skip(id, draft);
        continue;
      }
      const modified = (value as { modified: string }).modified;
      if (newest === undefined || osvTimeKey(modified) > osvTimeKey(newest)) newest = modified;
      yield draft;
    }
  } catch (error) {
    if (!(error instanceof ZipFormatError)) throw error;
    gap("zip-unreadable"); // the records before the break are kept
    return undefined;
  }
  return newest;
}

/** One ecosystem's Sync; returns its new cursor value, or undefined to keep none. */
async function* syncEcosystem(
  ecosystem: string,
  coveredUntil: string | undefined,
  context: EcosystemContext,
  note: (message: string) => void,
): AsyncGenerator<SourceRecordDraft, string | undefined, void> {
  const changed = await changedRows(context.request, ecosystem, coveredUntil);
  if (changed === null) {
    note(`"${ecosystem}" has no folder in the OSV export; nothing read`);
    return coveredUntil;
  }
  if (changed.unreadableRows > 0) {
    note(`"${ecosystem}": left out ${changed.unreadableRows} unreadable modified_id.csv row(s)`);
  }
  if (changed.newest === undefined) return coveredUntil; // no records yet
  if (coveredUntil === undefined) {
    // Up to the zip's own newest record: anything after it is in the next CSV.
    // A refused zip is a recorded gap; carry on from the CSV's newest row.
    const zipNewest = yield* recordsInZip(ecosystem, context);
    return laterButNotAfter(context.now, zipNewest ?? changed.newest);
  }
  const restartAt = yield* recordsOneByOne(ecosystem, changed.rows, context);
  if (restartAt !== undefined) {
    note(`"${ecosystem}": not every change was read; carrying on from ${restartAt} next Sync`);
    return laterButNotAfter(context.now, restartAt);
  }
  return laterButNotAfter(context.now, changed.newest, coveredUntil);
}

async function* syncOsv({
  cursor,
  identifiers,
  request,
  now,
  note = () => {},
  recordSkip = () => {},
}: SourceSyncInput): AsyncGenerator<SourceRecordDraft, SyncCursor | undefined, void> {
  // Catalog text, not upstream text, so it is safe to name in a note.
  const unsupported = new Set<string>();
  const ecosystems = catalogEcosystems(identifiers, (name) => unsupported.add(name));
  for (const name of unsupported) note(`left out "${name}", an ecosystem OSV does not know`);

  const previous = cursorSchema.safeParse(cursor);
  const covered: Record<string, string> = {};
  const budget = { left: MAX_RECORDS_ONE_BY_ONE };
  let firstFailure: unknown;
  let read = 0;
  for (const ecosystem of ecosystems) {
    const before = previous.success ? previous.data.ecosystems[ecosystem] : undefined;
    const skipped: string[] = [];
    const context: EcosystemContext = {
      request,
      now,
      budget,
      skip: (id, reason) => {
        skipped.push(id);
        recordSkip({ kind: "skipped-record", key: id, reason });
      },
      gap: (reason) => {
        const what = reason === "zip-too-large" ? "all.zip is too large" : "all.zip is broken";
        note(`"${ecosystem}": ${what}; its history was not read`);
        recordSkip({ kind: "gap", key: ecosystem, reason });
      },
    };
    try {
      const after = yield* syncEcosystem(ecosystem, before, context, note);
      if (after !== undefined) covered[ecosystem] = after;
      read += 1;
    } catch (error) {
      // One ecosystem that cannot be read must not hold back the others.
      if (!(error instanceof SourceFetchError)) throw error;
      firstFailure ??= error;
      note(`"${ecosystem}" could not be read (${error.failure}); trying again next Sync`);
      if (before !== undefined) covered[ecosystem] = before;
    }
    if (skipped.length > 0) {
      note(
        `"${ecosystem}": left out ${skipped.length} record(s): ` +
          `${skipped.slice(0, 20).join(", ")}${skipped.length > 20 ? ", ..." : ""}`,
      );
    }
  }
  if (firstFailure !== undefined && read === 0) throw firstFailure;
  const next: SyncCursor = { ecosystems: covered };
  return next;
}

export const osvSource: Source = {
  id: OSV_SOURCE_ID,
  route: "aggregator",
  key: "none",
  // The export bucket publishes no rate limit; stay polite.
  rateLimit: { requests: 10, perSeconds: 1 },
  allowedHosts: [OSV_EXPORT_HOST],
  maxResponseBytes: OSV_MAX_RESPONSE_BYTES,
  // A first Sync downloads whole ecosystem zips.
  timeoutMs: 5 * 60_000,
  // shortcut: a package in an ecosystem OSV does not know still shows OSV; check `osvEcosystemName` if that misleads.
  matchesOn: ["package"],
  attribution: {
    name: "OSV",
    homepage: "https://osv.dev/",
    termsUrl: "https://google.github.io/osv.dev/data/#data-sources",
    recordUrl: (id) => `https://osv.dev/vulnerability/${encodeURIComponent(id)}`,
    notice:
      "OSV gathers records from many vulnerability databases, each under its own licence; " +
      "each record links to its original source.",
  },
  terms: {
    publisher: "OSV (Google Open Source Security)",
    homeUrl: "https://osv.dev/",
    termsUrl: "https://google.github.io/osv.dev/data/",
    licence: "custom",
    attribution: "OSV records, each credited to its original database.",
    notices: [
      "OSV gathers records from many vulnerability databases, each under its own licence; each record links to its original source.",
    ],
    store: "full",
    display: "full",
    redistribute: "share-alike",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-20",
    review: "reviewed",
    caveats:
      "The licence differs per upstream (osv-upstreams.ts). Some are share-alike (Ubuntu, Alpine). Records from a non-commercial upstream (Chainguard) are not stored. A record whose ID prefix is not in the table has an unknown upstream.",
  },
  sync: syncOsv,
};
