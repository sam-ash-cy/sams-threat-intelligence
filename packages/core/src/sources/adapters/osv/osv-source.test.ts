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
  // Up to the zip's newest record, nanoseconds kept.
  expect(run.cursor).toEqual({ ecosystems: { Packagist: NEWEST_MODIFIED } });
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

test("a later Sync reads the CSV only as far as its cursor and fetches each change, oldest first", async () => {
  const run = await runSync({
    now: NOW,
    // Same millisecond as GHSA_SECOND's row, but earlier nanoseconds: that row is changed.
    cursor: { ecosystems: { Packagist: "2026-12-17T20:21:36.057000001Z" } },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      [osvRecordUrl("Packagist", GHSA_NEWEST)]: jsonResponse(
        recordWithId(GHSA_NEWEST, NEWEST_MODIFIED),
      ),
      [osvRecordUrl("Packagist", GHSA_SECOND)]: jsonResponse(
        recordWithId(GHSA_SECOND, SECOND_MODIFIED),
      ),
    },
  });
  expect(run.drafts.map((d) => d.externalId)).toEqual([GHSA_SECOND, GHSA_NEWEST]);
  expect(run.calls.map((c) => c.url)).toEqual([
    CSV,
    osvRecordUrl("Packagist", GHSA_SECOND),
    osvRecordUrl("Packagist", GHSA_NEWEST),
  ]);
  expect(run.cursor).toEqual({ ecosystems: { Packagist: NEWEST_MODIFIED } });
});

test("a record missing for over a day, or not the one asked for, is skipped and recorded", async () => {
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
    { kind: "skipped-record", key: GHSA_SECOND, reason: "unreadable" },
    { kind: "skipped-record", key: GHSA_NEWEST, reason: "not-served" },
  ]);
  expect(run.cursor).toEqual({ ecosystems: { Packagist: NEWEST_MODIFIED } });
});

test("a recent record not served yet, or older than its row, is asked again next Sync", async () => {
  const soon = new Date("2026-12-18T00:00:00Z");
  const run = await runSync({
    now: soon,
    cursor: { ecosystems: { Packagist: "2026-12-17T20:00:00Z" } },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      // A stale copy: older than the CSV row says. It must not overwrite a newer one.
      [osvRecordUrl("Packagist", GHSA_SECOND)]: jsonResponse(
        recordWithId(GHSA_SECOND, "2026-12-01T00:00:00Z"),
      ),
      [osvRecordUrl("Packagist", GHSA_NEWEST)]: jsonResponse(
        recordWithId(GHSA_NEWEST, NEWEST_MODIFIED),
      ),
    },
  });
  expect(run.drafts.map((d) => d.externalId)).toEqual([GHSA_NEWEST]);
  expect(run.skips).toEqual([]);
  expect(run.cursor).toEqual({ ecosystems: { Packagist: SECOND_MODIFIED } });
});

test("a backlog longer than one Sync's budget carries on from the first row not read", async () => {
  const count = MAX_RECORDS_ONE_BY_ONE + 5;
  const ids = Array.from({ length: count }, (_, i) => `GHSA-many-${String(i).padStart(5, "0")}`);
  // Newest first, one second apart: the oldest is ids[count - 1].
  const modifiedOf = (i: number) => new Date(Date.UTC(2026, 11, 18) - i * 1000).toISOString();
  const routes: Record<string, Response> = {
    [CSV]: textResponse(ids.map((id, i) => `${modifiedOf(i)},${id}`).join("\n")),
  };
  ids.forEach((id, i) => {
    routes[osvRecordUrl("Packagist", id)] = jsonResponse(recordWithId(id, modifiedOf(i)));
  });
  const run = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-01T00:00:00Z" } },
    routes,
  });
  expect(run.drafts).toHaveLength(MAX_RECORDS_ONE_BY_ONE);
  expect(run.drafts[0]?.externalId).toBe(ids[count - 1]);
  expect(run.calls.map((c) => c.url)).not.toContain(ZIP);
  // The five newest are left: the next Sync starts at the oldest of them.
  expect(run.cursor).toEqual({ ecosystems: { Packagist: modifiedOf(4) } });
});

test("one failing record is passed; three failing in a row stop the ecosystem", async () => {
  const lone = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-17T20:00:00Z" } },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      [osvRecordUrl("Packagist", GHSA_SECOND)]: textResponse("", 500),
      [osvRecordUrl("Packagist", GHSA_NEWEST)]: jsonResponse(
        recordWithId(GHSA_NEWEST, NEWEST_MODIFIED),
      ),
    },
  });
  expect(lone.drafts.map((d) => d.externalId)).toEqual([GHSA_NEWEST]);
  expect(lone.skips).toEqual([
    { kind: "skipped-record", key: GHSA_SECOND, reason: "fetch-failed" },
  ]);

  const down = await syncSourceWithFakes(osvSource, {
    now: NOW,
    identifiers: [drupalCore],
    cursor: { ecosystems: { Packagist: "2025-01-01T00:00:00Z" } },
    routes: {
      [CSV]: textResponse(await recordedCsv()),
      [osvRecordUrl("Packagist", "DRUPAL-CORE-2018-002")]: textResponse("", 500),
      [osvRecordUrl("Packagist", GHSA_SECOND)]: textResponse("", 500),
      [osvRecordUrl("Packagist", GHSA_NEWEST)]: textResponse("", 500),
    },
  });
  // The export never answered: the Sync fails and keeps its cursor.
  expect(down.error).toBeInstanceOf(SourceFetchError);
});

test("a row dated in the future never moves the cursor past now", async () => {
  const run = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-17T23:00:00Z" } },
    routes: {
      [CSV]: textResponse(`2099-01-01T00:00:00Z,GHSA-from-the-future\n${await recordedCsv()}`),
      [osvRecordUrl("Packagist", "GHSA-from-the-future")]: jsonResponse(
        recordWithId("GHSA-from-the-future", "2099-01-01T00:00:00Z"),
      ),
    },
  });
  expect(run.drafts).toHaveLength(1);
  expect(run.cursor).toEqual({ ecosystems: { Packagist: NOW.toISOString() } });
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
    ecosystems: { Packagist: "2026-12-17T23:00:00Z", PyPI: "2026-12-01T00:00:00Z" },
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

test("a record from a non-commercial upstream (Chainguard) is not stored, and is recorded (ADR-0043)", async () => {
  const CGA = "CGA-abcd-1234-efgh";
  const zip = await zipOf([recordWithId(GHSA_NEWEST, NEWEST_MODIFIED), recordWithId(CGA)]);
  const fromZip = await runSync({
    now: NOW,
    routes: { [CSV]: textResponse(await recordedCsv()), [ZIP]: zipResponse(zip) },
  });
  expect(fromZip.drafts.map((d) => d.externalId)).toEqual([GHSA_NEWEST]);
  expect(fromZip.skips).toEqual([
    { kind: "skipped-record", key: CGA, reason: "non-commercial-upstream" },
  ]);

  // One by one, the record is not even downloaded.
  const csv = `2026-12-17T22:30:03.619895625Z,${CGA}\n`;
  const oneByOne = await runSync({
    now: NOW,
    cursor: { ecosystems: { Packagist: "2026-12-17T20:00:00Z" } },
    routes: { [CSV]: textResponse(csv) },
  });
  expect(oneByOne.drafts).toEqual([]);
  expect(oneByOne.skips).toEqual([
    { kind: "skipped-record", key: CGA, reason: "non-commercial-upstream" },
  ]);
  expect(oneByOne.calls.map((c) => c.url)).toEqual([CSV]);
});
