import { expect, test } from "bun:test";
import { jsonResponse, type SyncWithFakesOptions, syncSourceWithFakes } from "@sti/testing";
import type { Identifier } from "../../../domain/identifier.ts";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import { buildZipForTests } from "../cve-list/build-zip-for-tests.ts";
import drupalCore2018002 from "./fixtures/vuln-DRUPAL-CORE-2018-002.json";
import {
  MAX_RECORDS_ONE_BY_ONE,
  osvEcosystemName,
  osvExportUrl,
  osvRecordUrl,
  osvSource,
} from "./osv-source.ts";

const NOW = new Date("2026-12-20T13:50:00Z");
const CSV = osvExportUrl("Packagist", "modified_id.csv");
const ZIP = osvExportUrl("Packagist", "all.zip");
const GHSA_NEWEST = "GHSA-w8m6-r35w-9xrq";
const GHSA_SECOND = "GHSA-cmcr-q4jf-p6q9";
const NEWEST_MODIFIED = "2026-12-17T22:30:03.619895625Z";
const SECOND_MODIFIED = "2026-12-17T20:21:36.057750648Z";

const drupalCore: Identifier = { kind: "package", ecosystem: "packagist", name: "drupal/core" };
const laravel: Identifier = { kind: "package", ecosystem: "Packagist", name: "laravel/framework" };

const recordedCsv = () => Bun.file(`${import.meta.dir}/fixtures/packagist-modified_id.csv`).text();

/** The recorded Drupal record under another ID, for tests that need more than one record. */
const recordWithId = (id: string, modified = drupalCore2018002.modified) => ({
  ...drupalCore2018002,
  id,
  modified,
});

const textResponse = (text: string, status = 200) =>
  new Response(text, { status, headers: { "content-type": "text/csv" } });
const zipResponse = (bytes: Uint8Array) =>
  new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: { "content-type": "application/zip" },
  });
const zipOf = (records: readonly { id: string }[]) =>
  buildZipForTests(records.map((r) => ({ name: `${r.id}.json`, content: JSON.stringify(r) })));

async function runSync(options: SyncWithFakesOptions) {
  const run = await syncSourceWithFakes(osvSource, { identifiers: [drupalCore], ...options });
  if (run.error !== undefined) throw run.error;
  return run;
}

test("is a well-formed bulk Source that reads only the OSV export bucket", () => {
  expect(() => checkSourceDefinition(osvSource)).not.toThrow();
  expect(osvSource.allowedHosts).toEqual(["osv-vulnerabilities.storage.googleapis.com"]);
});

test("spells ecosystems the way OSV does, and builds safe export URLs", () => {
  expect(osvEcosystemName("packagist")).toBe("Packagist");
  expect(osvEcosystemName("debian:12")).toBe("Debian:12");
  expect(osvEcosystemName("Composer")).toBeUndefined();
  expect(osvRecordUrl("PyPI", "PYSEC-2024-1")).toBe(
    "https://osv-vulnerabilities.storage.googleapis.com/PyPI/PYSEC-2024-1.json",
  );
  expect(osvExportUrl("GitHub Actions", "all.zip")).toBe(
    "https://osv-vulnerabilities.storage.googleapis.com/GitHub%20Actions/all.zip",
  );
  expect(() => osvRecordUrl("PyPI", "../../admin")).toThrow();
});

test("a new ecosystem is read from its zip: every record, whichever package it is for", async () => {
  const zip = await buildZipForTests([
    {
      name: `${GHSA_NEWEST}.json`,
      content: JSON.stringify(recordWithId(GHSA_NEWEST, NEWEST_MODIFIED)),
    },
    { name: "DRUPAL-CORE-2018-002.json", content: JSON.stringify(drupalCore2018002) },
    { name: "README.txt", content: "not a record" },
    { name: "GHSA-not-json.json", content: "{" },
    { name: "GHSA-other-name.json", content: JSON.stringify(recordWithId("GHSA-elsewhere")) },
  ]);
  const run = await runSync({
    now: NOW,
    // Two Catalog packages in one ecosystem: one folder is read, once.
    identifiers: [drupalCore, laravel],
    routes: { [CSV]: textResponse(await recordedCsv()), [ZIP]: zipResponse(zip) },
  });
  expect(run.drafts.map((d) => d.externalId)).toEqual([GHSA_NEWEST, "DRUPAL-CORE-2018-002"]);
  expect(run.drafts[1]).toMatchObject({
    sourceId: "osv",
    payload: drupalCore2018002,
    modifiedAt: new Date(drupalCore2018002.modified),
  });
  expect(run.skips).toEqual([
    { kind: "skipped-record", key: "GHSA-not-json", reason: "unreadable" },
    { kind: "skipped-record", key: "GHSA-other-name", reason: "unreadable" },
  ]);
  // Up to the zip's newest record, at millisecond precision.
  expect(run.cursor).toEqual({ ecosystems: { Packagist: "2026-12-17T22:30:03.619Z" } });
  expect(run.calls.map((c) => c.url)).toEqual([CSV, ZIP]);
});

test("a cursor from the per-package phase counts as a first Sync", async () => {
  const run = await runSync({
    now: NOW,
    cursor: { since: "2026-12-19T00:00:00.000Z", packages: ["Packagist:drupal/core"], retry: [] },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      [ZIP]: zipResponse(await zipOf([drupalCore2018002])),
    },
  });
  expect(run.calls.map((c) => c.url)).toEqual([CSV, ZIP]);
  expect(run.drafts).toHaveLength(1);
});

test("a later Sync reads the CSV only as far as its cursor and fetches each change", async () => {
  const run = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-17T20:21:36.057Z" } },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      [osvRecordUrl("Packagist", GHSA_NEWEST)]: jsonResponse(
        recordWithId(GHSA_NEWEST, NEWEST_MODIFIED),
      ),
      // The boundary row is read again: its nanoseconds are not in the cursor.
      [osvRecordUrl("Packagist", GHSA_SECOND)]: jsonResponse(
        recordWithId(GHSA_SECOND, SECOND_MODIFIED),
      ),
    },
  });
  expect(run.drafts.map((d) => d.externalId)).toEqual([GHSA_NEWEST, GHSA_SECOND]);
  expect(run.calls.map((c) => c.url)).not.toContain(ZIP);
  expect(run.cursor).toEqual({ ecosystems: { Packagist: NEWEST_MODIFIED } });
});

test("a listed record that answers 404, or is not the one asked for, is skipped and recorded", async () => {
  const run = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-17T20:00:00Z" } },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      [osvRecordUrl("Packagist", GHSA_NEWEST)]: textResponse("<Error>NoSuchKey</Error>", 404),
      [osvRecordUrl("Packagist", GHSA_SECOND)]: jsonResponse(recordWithId("GHSA-xxxx-xxxx-xxxx")),
    },
  });
  expect(run.drafts).toEqual([]);
  expect(run.skips).toEqual([
    { kind: "skipped-record", key: GHSA_NEWEST, reason: "not-served" },
    { kind: "skipped-record", key: GHSA_SECOND, reason: "unreadable" },
  ]);
  expect(run.cursor).toEqual({ ecosystems: { Packagist: NEWEST_MODIFIED } });
});

test("more changes than can be fetched one by one are read from the zip", async () => {
  const rows = Array.from(
    { length: MAX_RECORDS_ONE_BY_ONE + 5 },
    (_, i) => `2026-12-18T00:00:00Z,GHSA-many-${i}`,
  );
  const run = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-01T00:00:00Z" } },
    routes: {
      [CSV]: textResponse(`${rows.join("\n")}\n`),
      [ZIP]: zipResponse(await zipOf([drupalCore2018002])),
    },
  });
  expect(run.calls.map((c) => c.url)).toEqual([CSV, ZIP]);
  expect(run.notes.join("\n")).toContain("reading the whole export");
});

test("a zip too large or broken is a recorded gap; the cursor moves to the CSV's newest row", async () => {
  for (const [zip, reason, maxBodyBytes] of [
    [new Uint8Array(5_000), "zip-too-large", 2_000],
    [new Uint8Array(100), "zip-unreadable", 20 * 1024 * 1024],
  ] as const) {
    const run = await runSync({
      now: NOW,
      maxBodyBytes,
      routes: { [CSV]: textResponse(await recordedCsv()), [ZIP]: zipResponse(zip) },
    });
    expect(run.skips).toEqual([{ kind: "gap", key: "Packagist", reason }]);
    expect(run.cursor).toEqual({ ecosystems: { Packagist: NEWEST_MODIFIED } });
  }
});

test("unreadable CSV rows are left out and noted; a runaway line fails the ecosystem", async () => {
  const run = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-17T22:00:00Z" } },
    routes: {
      [CSV]: textResponse(
        `soon,GHSA-a\n2026-12-17T23:00:00Z,../etc\n2026-12-17T22:30:03Z,${GHSA_NEWEST},x\n${await recordedCsv()}`,
      ),
      [osvRecordUrl("Packagist", GHSA_NEWEST)]: jsonResponse(
        recordWithId(GHSA_NEWEST, NEWEST_MODIFIED),
      ),
    },
  });
  expect(run.drafts.map((d) => d.externalId)).toEqual([GHSA_NEWEST]);
  expect(run.notes.join("\n")).toContain("left out 3 unreadable modified_id.csv row(s)");

  const runaway = await syncSourceWithFakes(osvSource, {
    now: NOW,
    identifiers: [drupalCore],
    routes: { [CSV]: textResponse("x".repeat(10_000)) },
  });
  expect(runaway.error).toBeInstanceOf(SourceFetchError);
  expect((runaway.error as SourceFetchError).failure).toBe("invalid-response");
});

test("one ecosystem that fails does not hold back the others; all failing fails the Sync", async () => {
  const pypiCsv = osvExportUrl("PyPI", "modified_id.csv");
  const pypi: Identifier = { kind: "package", ecosystem: "PyPI", name: "django" };
  const run = await runSync({
    now: NOW,
    identifiers: [drupalCore, pypi],
    cursor: { ecosystems: { Packagist: "2026-12-17T23:00:00Z", PyPI: "2026-12-01T00:00:00Z" } },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      [pypiCsv]: textResponse("", 500),
    },
  });
  // PyPI keeps its cursor and is tried again next Sync.
  expect(run.cursor).toEqual({
    ecosystems: { Packagist: NEWEST_MODIFIED, PyPI: "2026-12-01T00:00:00Z" },
  });
  expect(run.notes.join("\n")).toContain('"PyPI" could not be read');

  const failed = await syncSourceWithFakes(osvSource, {
    now: NOW,
    identifiers: [pypi],
    routes: { [pypiCsv]: textResponse("", 500) },
  });
  expect(failed.error).toBeInstanceOf(SourceFetchError);
});

test("only package Identifiers in known ecosystems are read; a suffix reads the whole folder", async () => {
  const run = await runSync({
    now: NOW,
    identifiers: [
      { kind: "package", ecosystem: "Composer", name: "x/y" },
      { kind: "package", ecosystem: "debian:12", name: "openssl" },
      { kind: "cpe", cpe: "cpe:2.3:a:php:php" },
    ],
    routes: { [osvExportUrl("Debian", "modified_id.csv")]: textResponse("", 404) },
  });
  expect(run.calls.map((c) => c.url)).toEqual([osvExportUrl("Debian", "modified_id.csv")]);
  expect(run.notes).toEqual([
    'left out "Composer", an ecosystem OSV does not know',
    '"Debian" has no folder in the OSV export; nothing read',
  ]);
  expect(run.cursor).toEqual({ ecosystems: {} });
});
