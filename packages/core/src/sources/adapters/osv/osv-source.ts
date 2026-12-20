import { z } from "zod";
import type { Identifier } from "../../../domain/identifier.ts";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import { isStorableSourceRecord } from "../../check-source-record-draft.ts";
import type { ConditionalFetch } from "../../conditional-fetch.ts";
import type { Source, SourceSyncInput, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { readZipEntries, ZipFormatError, type ZipLimits } from "../cve-list/read-zip-entries.ts";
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
 *   2. Fetches each changed record on its own, or, for a new ecosystem or
 *      more than `MAX_RECORDS_ONE_BY_ONE` changes, reads `all.zip` instead.
 *
 * Every record in the ecosystem is kept, whichever Product it affects; the
 * matcher links records to Products later by Identifier (ADR-0005, ADR-0013).
 * The cursor is `{ ecosystems: { <name>: <newest modified read> } }`.
 *
 * Bad data is skipped and recorded, never fatal (ADR-0024): a row or record
 * that is not usable is a `skipped-record`, a zip that is too large or
 * unreadable a `gap` keyed by the ecosystem. An ecosystem that fails to
 * download keeps its cursor and is tried again next Sync; the Sync fails only
 * when every ecosystem failed.
 */

export const OSV_SOURCE_ID = "osv";
export const OSV_EXPORT_HOST = "osv-vulnerabilities.storage.googleapis.com";

/** More changes than this in one ecosystem are read from its zip, not one request each. */
export const MAX_RECORDS_ONE_BY_ONE = 1000;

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
const vulnerabilitySchema = z.looseObject({ id: osvId, modified: z.iso.datetime() });
const cursorSchema = z.object({
  ecosystems: z.record(z.string(), z.iso.datetime({ offset: true })),
});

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

interface ChangedRows {
  /** The modified time of the CSV's first row, the newest change; undefined for an empty CSV. */
  readonly newest: string | undefined;
  /** IDs changed at or after the cursor, newest first; null when there were too many to list. */
  readonly ids: readonly string[] | null;
  readonly unreadableRows: number;
}

/**
 * Reads `modified_id.csv` from the top, as far as rows changed at or after
 * `since` (the boundary row is read again, since times share milliseconds),
 * then stops the download. With no `since`, reads only the first row. Null
 * when the ecosystem has no export folder.
 */
async function changedRows(
  request: ConditionalFetch,
  ecosystem: string,
  since: number | undefined,
): Promise<ChangedRows | null> {
  const url = osvExportUrl(ecosystem, "modified_id.csv");
  const response = await request.fetch(url, { stream: true, acceptStatuses: [200, 404] });
  if (response.status === 404) return null;
  let newest: string | undefined;
  const ids = new Set<string>();
  let unreadableRows = 0;
  let tooMany = false;
  try {
    for await (const line of readTextLines(response.bodyChunks(), MAX_CSV_LINE_CHARACTERS)) {
      if (line.trim() === "") continue;
      const [modified = "", id = "", ...rest] = line.trim().split(",");
      const time = z.iso.datetime().safeParse(modified).success ? Date.parse(modified) : NaN;
      if (rest.length > 0 || !OSV_ID_PATTERN.test(id) || Number.isNaN(time)) {
        unreadableRows += 1;
        continue;
      }
      if (newest === undefined) newest = modified;
      if (since === undefined || time < since) break;
      ids.add(id);
      if (ids.size > MAX_RECORDS_ONE_BY_ONE) {
        tooMany = true;
        break;
      }
    }
  } catch (error) {
    if (error instanceof TextLineError) throw invalidResponse(url, error.message.toLowerCase());
    throw error;
  } finally {
    await response.discardBody();
  }
  return { newest, ids: since === undefined || tooMany ? null : [...ids], unreadableRows };
}

type SkipReason = "not-served" | "not-storable" | "too-large" | "unreadable";

interface EcosystemContext {
  readonly request: ConditionalFetch;
  readonly skip: (id: string, reason: SkipReason) => void;
  readonly gap: (reason: "zip-too-large" | "zip-unreadable") => void;
}

/** A draft from one record's JSON, or the reason it cannot be stored. */
function draftFromRecord(value: unknown, expectedId: string): SourceRecordDraft | SkipReason {
  const parsed = vulnerabilitySchema.safeParse(value);
  // Its ID must be the one asked for, so one record cannot overwrite another.
  if (!parsed.success || parsed.data.id !== expectedId) return "unreadable";
  const draft: SourceRecordDraft = {
    sourceId: OSV_SOURCE_ID,
    externalId: parsed.data.id,
    payload: value,
    modifiedAt: new Date(parsed.data.modified),
  };
  // One record the runner would refuse (too large, a NUL) must not fail every Sync.
  return isStorableSourceRecord(draft, OSV_SOURCE_ID) ? draft : "not-storable";
}

async function* recordsOneByOne(
  ecosystem: string,
  ids: readonly string[],
  { request, skip }: EcosystemContext,
): AsyncGenerator<SourceRecordDraft, void, void> {
  for (const id of ids) {
    const url = osvRecordUrl(ecosystem, id);
    const response = await request.fetch(url, { acceptStatuses: [200, 404] });
    if (response.status === 404) {
      skip(id, "not-served"); // listed, then withdrawn or not yet exported
      continue;
    }
    let value: unknown;
    try {
      value = response.json();
    } catch {
      value = undefined;
    }
    const draft = draftFromRecord(value, id);
    if (typeof draft === "string") skip(id, draft);
    else yield draft;
  }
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
  let newest = Number.NEGATIVE_INFINITY;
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
      newest = Math.max(newest, draft.modifiedAt?.getTime() ?? newest);
      yield draft;
    }
  } catch (error) {
    if (!(error instanceof ZipFormatError)) throw error;
    gap("zip-unreadable"); // the records before the break are kept
    return undefined;
  }
  return Number.isFinite(newest) ? new Date(newest).toISOString() : undefined;
}

/** One ecosystem's Sync; returns its new cursor value, or undefined to keep none. */
async function* syncEcosystem(
  ecosystem: string,
  coveredUntil: string | undefined,
  context: EcosystemContext,
  note: (message: string) => void,
): AsyncGenerator<SourceRecordDraft, string | undefined, void> {
  const since = coveredUntil === undefined ? undefined : Date.parse(coveredUntil);
  const rows = await changedRows(context.request, ecosystem, since);
  if (rows === null) {
    note(`"${ecosystem}" has no folder in the OSV export; nothing read`);
    return coveredUntil;
  }
  if (rows.unreadableRows > 0) {
    note(`"${ecosystem}": left out ${rows.unreadableRows} unreadable modified_id.csv row(s)`);
  }
  if (rows.newest === undefined) return coveredUntil; // no records yet
  if (rows.ids !== null) {
    yield* recordsOneByOne(ecosystem, rows.ids, context);
    return rows.newest;
  }
  if (coveredUntil !== undefined) {
    note(`"${ecosystem}": over ${MAX_RECORDS_ONE_BY_ONE} changes, reading the whole export`);
  }
  // Up to the zip's own newest record: anything after it is in the next CSV.
  // A refused zip is a recorded gap; carry on from the CSV's newest row.
  return (yield* recordsInZip(ecosystem, context)) ?? rows.newest;
}

async function* syncOsv({
  cursor,
  identifiers,
  request,
  note = () => {},
  recordSkip = () => {},
}: SourceSyncInput): AsyncGenerator<SourceRecordDraft, SyncCursor | undefined, void> {
  // Catalog text, not upstream text, so it is safe to name in a note.
  const unsupported = new Set<string>();
  const ecosystems = catalogEcosystems(identifiers, (name) => unsupported.add(name));
  for (const name of unsupported) note(`left out "${name}", an ecosystem OSV does not know`);

  const previous = cursorSchema.safeParse(cursor);
  const covered: Record<string, string> = {};
  let firstFailure: unknown;
  let read = 0;
  for (const ecosystem of ecosystems) {
    const before = previous.success ? previous.data.ecosystems[ecosystem] : undefined;
    const skipped: string[] = [];
    const context: EcosystemContext = {
      request,
      skip: (id, reason) => {
        skipped.push(id);
        recordSkip({ kind: "skipped-record", key: id, reason });
      },
      gap: (reason) => {
        note(
          `"${ecosystem}": ${reason === "zip-too-large" ? "all.zip is too large" : "all.zip is broken"}; its history was not read`,
        );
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
  sync: syncOsv,
};
