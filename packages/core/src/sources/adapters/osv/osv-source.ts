import { z } from "zod";
import type { Identifier } from "../../../domain/identifier.ts";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import { isStorableSourceRecord } from "../../check-source-record-draft.ts";
import type { ConditionalFetch } from "../../conditional-fetch.ts";
import type { Source, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";

/**
 * OSV (osv.dev), queried per Product by package Identifier (ADR-0006,
 * ADR-0018 testing phase, ADR-0024).
 *
 *   1. `POST /v1/querybatch` with one query per Catalog package. OSV answers
 *      with each package's vulnerability IDs and modified times, paged with a
 *      `next_page_token` per query.
 *   2. `GET /v1/vulns/<id>` for each vulnerability that is new to us: every
 *      one for a package first seen in this Sync, otherwise those modified
 *      since the last Sync (less an overlap for OSV's indexing delay).
 *
 * The cursor is `{ since, packages, retry }`: when the last Sync started,
 * which packages it queried, and the IDs listed but not yet served (asked
 * again next Sync). A record not stored (too large, a NUL), or a 404 over the
 * retry limit, goes to the runner through `recordSkip` (`source_skips`). The adapter never decides which Product a record
 * belongs to; the matcher does that from the stored payload (ADR-0013).
 */

export const OSV_SOURCE_ID = "osv";
const API = "https://api.osv.dev/v1";
export const OSV_QUERYBATCH_URL = `${API}/querybatch`;

/** Queries sent in one querybatch request; OSV pages anything larger. */
export const MAX_QUERIES_PER_BATCH = 1000;
/** Rounds of `next_page_token` followed per batch, against a server that never stops paging. */
export const MAX_PAGE_ROUNDS = 50;
/** Records modified this long before the last Sync started are fetched again, in case OSV indexed them late. */
export const MODIFIED_OVERLAP_MS = 24 * 3_600_000;

/** OSV IDs such as GHSA-7fh9-933g-885p, DRUPAL-CORE-2018-002 or PYSEC-2024-1. Others are refused. */
const OSV_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

/**
 * The ecosystems OSV knows (osv-schema's list), keyed in lower case so a
 * Catalog may write `packagist` for `Packagist`. A query for any other name
 * could make OSV refuse the whole batch, so such packages are not sent. A
 * suffix after ":" (`Debian:12`, `Ubuntu:22.04:LTS`) is kept as written.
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

/** Records that answered 404 and are tried again next Sync; more than this are dropped. */
export const MAX_RETRIED_IDS = 1000;

const osvId = z.string().regex(OSV_ID_PATTERN);

const querybatchSchema = z.looseObject({
  results: z.array(
    z.looseObject({
      vulns: z.array(z.looseObject({ id: osvId, modified: z.iso.datetime() })).optional(),
      next_page_token: z.string().min(1).optional(),
    }),
  ),
});

const vulnerabilitySchema = z.looseObject({ id: osvId, modified: z.iso.datetime() });

const cursorSchema = z.object({
  since: z.iso.datetime({ offset: true }),
  packages: z.array(z.string()),
  /** Listed by querybatch but not yet served: fetched again whatever their modified time. */
  retry: z.array(osvId).default([]),
});

interface PackageQuery {
  readonly key: string;
  readonly package: { readonly ecosystem: string; readonly name: string };
}

/** OSV's spelling of an ecosystem, or undefined for one OSV does not know. */
export function osvEcosystemName(ecosystem: string): string | undefined {
  const colon = ecosystem.indexOf(":");
  const base = colon === -1 ? ecosystem : ecosystem.slice(0, colon);
  const known = OSV_ECOSYSTEMS.get(base.toLowerCase());
  return known === undefined ? undefined : known + (colon === -1 ? "" : ecosystem.slice(colon));
}

export function osvVulnerabilityUrl(id: string): string {
  if (!OSV_ID_PATTERN.test(id)) throw new Error("Not an OSV ID");
  return `${API}/vulns/${encodeURIComponent(id)}`;
}

function invalidResponse(url: string, problem: string): SourceFetchError {
  return new SourceFetchError("invalid-response", `${describeUrlForErrors(url)} ${problem}`);
}

/**
 * One query per distinct package Identifier; other Identifier kinds mean
 * nothing to OSV. A package in an ecosystem OSV does not know is left out
 * and its ecosystem passed to `unsupported`.
 */
function packageQueries(
  identifiers: readonly Identifier[],
  unsupported: (ecosystem: string) => void,
): PackageQuery[] {
  const queries = new Map<string, PackageQuery>();
  for (const identifier of identifiers) {
    if (identifier.kind !== "package") continue;
    const ecosystem = osvEcosystemName(identifier.ecosystem);
    if (ecosystem === undefined) {
      unsupported(identifier.ecosystem);
      continue;
    }
    const key = `${ecosystem}:${identifier.name}`;
    if (!queries.has(key)) queries.set(key, { key, package: { ecosystem, name: identifier.name } });
  }
  return [...queries.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Every vulnerability ID and modified time OSV lists for each query, following page tokens. */
async function listVulnerabilities(
  request: ConditionalFetch,
  queries: readonly PackageQuery[],
): Promise<Map<string, { id: string; modified: string }[]>> {
  const found = new Map<string, { id: string; modified: string }[]>(
    queries.map((q) => [q.key, []]),
  );
  for (let start = 0; start < queries.length; start += MAX_QUERIES_PER_BATCH) {
    let pending = queries
      .slice(start, start + MAX_QUERIES_PER_BATCH)
      .map((query) => ({ query, pageToken: undefined as string | undefined }));
    for (let round = 0; pending.length > 0; round += 1) {
      if (round >= MAX_PAGE_ROUNDS) {
        throw invalidResponse(OSV_QUERYBATCH_URL, "kept paging past the limit");
      }
      const response = await request.fetch(OSV_QUERYBATCH_URL, {
        method: "POST",
        json: {
          queries: pending.map(({ query, pageToken }) => ({
            package: query.package,
            ...(pageToken === undefined ? {} : { page_token: pageToken }),
          })),
        },
      });
      const parsed = querybatchSchema.safeParse(response.json());
      if (!parsed.success || parsed.data.results.length !== pending.length) {
        throw invalidResponse(OSV_QUERYBATCH_URL, "did not have the expected shape");
      }
      const next: typeof pending = [];
      parsed.data.results.forEach((result, index) => {
        const asked = pending[index];
        if (asked === undefined) return;
        found.get(asked.query.key)?.push(...(result.vulns ?? []));
        if (result.next_page_token !== undefined) {
          next.push({ query: asked.query, pageToken: result.next_page_token });
        }
      });
      pending = next;
    }
  }
  return found;
}

async function fetchVulnerability(
  request: ConditionalFetch,
  id: string,
): Promise<SourceRecordDraft | null> {
  const url = osvVulnerabilityUrl(id);
  const response = await request.fetch(url, { acceptStatuses: [200, 404] });
  if (response.status === 404) return null; // listed, then withdrawn or not yet served
  const value = response.json();
  const parsed = vulnerabilitySchema.safeParse(value);
  if (!parsed.success) throw invalidResponse(url, "did not have the expected shape");
  if (parsed.data.id !== id) throw invalidResponse(url, "returned a different vulnerability");
  return {
    sourceId: OSV_SOURCE_ID,
    externalId: parsed.data.id,
    payload: value,
    modifiedAt: new Date(parsed.data.modified),
  };
}

export const osvSource: Source = {
  id: OSV_SOURCE_ID,
  route: "aggregator",
  key: "none",
  // OSV publishes no rate limit; stay polite.
  rateLimit: { requests: 10, perSeconds: 1 },
  allowedHosts: ["api.osv.dev"],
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
  async *sync({ cursor, identifiers, request, now, note = () => {}, recordSkip = () => {} }) {
    // Catalog text, not upstream text, so it is safe to name in a note.
    const unsupported = new Map<string, number>();
    const queries = packageQueries(identifiers, (ecosystem) => {
      unsupported.set(ecosystem, (unsupported.get(ecosystem) ?? 0) + 1);
    });
    for (const [ecosystem, count] of unsupported) {
      note(`left out ${count} package(s) in "${ecosystem}", an ecosystem OSV does not know`);
    }
    const previous = cursorSchema.safeParse(cursor);
    const known = new Set(previous.success ? previous.data.packages : []);
    const retry = new Set(previous.success ? previous.data.retry : []);
    const threshold = previous.success
      ? new Date(previous.data.since).getTime() - MODIFIED_OVERLAP_MS
      : Number.NEGATIVE_INFINITY;

    const listed = await listVulnerabilities(request, queries);
    const wanted = new Set<string>();
    for (const query of queries) {
      const isNewPackage = !known.has(query.key);
      for (const vuln of listed.get(query.key) ?? []) {
        if (isNewPackage || retry.has(vuln.id) || Date.parse(vuln.modified) > threshold) {
          wanted.add(vuln.id);
        }
      }
    }
    const notServed: string[] = [];
    const unstorable: string[] = [];
    for (const id of wanted) {
      const draft = await fetchVulnerability(request, id);
      if (draft === null) notServed.push(id);
      // One record the runner would refuse (too large, a NUL) must not fail every Sync.
      else if (!isStorableSourceRecord(draft, OSV_SOURCE_ID)) {
        unstorable.push(id);
        recordSkip({ kind: "skipped-record", key: id, reason: "not-storable" });
      } else yield draft;
    }
    if (unstorable.length > 0) {
      note(
        `left out ${unstorable.length} record(s) too large or not storable: ` +
          `${unstorable.slice(0, 20).join(", ")}${unstorable.length > 20 ? ", ..." : ""}`,
      );
    }

    if (notServed.length > 0) {
      const dropped = Math.max(0, notServed.length - MAX_RETRIED_IDS);
      // Over the retry limit: not asked again, so recorded as left out.
      for (const id of notServed.slice(MAX_RETRIED_IDS)) {
        recordSkip({ kind: "skipped-record", key: id, reason: "not-served" });
      }
      note(
        `${notServed.length} listed record(s) answered 404; asking again next Sync` +
          (dropped > 0 ? ` (${dropped} over the limit of ${MAX_RETRIED_IDS} dropped)` : ""),
      );
    }
    const next: SyncCursor = {
      since: now.toISOString(),
      packages: queries.map((q) => q.key),
      retry: notServed.slice(0, MAX_RETRIED_IDS),
    };
    return next;
  },
};
