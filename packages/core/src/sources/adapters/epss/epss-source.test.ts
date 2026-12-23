import { describe, expect, test } from "bun:test";
import { syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import type { SourceFetchError } from "../../source-fetch-error.ts";
import { EPSS_URL, epssSource, MAX_EPSS_BAD_ROWS } from "./epss-source.ts";

const NOW = new Date("2026-12-23T18:00:00Z");
/** The first lines of the real file of 2026-12-23. */
const csv = await Bun.file(new URL("./fixtures/epss-scores.csv", import.meta.url)).text();
const [HEADER, COLUMNS] = csv.split("\n");

const gzipped = (text: string) =>
  new Response(Bun.gzipSync(new TextEncoder().encode(text)), {
    headers: { etag: '"abc"' },
  });
const sync = (response: Response) =>
  syncSourceWithFakes(epssSource, { routes: { [EPSS_URL]: response }, now: NOW });

test("is a well-formed Source with no key", () => {
  expect(() => checkSourceDefinition(epssSource)).not.toThrow();
  expect(epssSource.key).toBe("none");
});

test("yields one score per CVE with the file's date and model version", async () => {
  const result = await sync(gzipped(csv));
  expect(result.error).toBeUndefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual([
    "CVE-1999-0001",
    "CVE-1999-0002",
    "CVE-1999-0003",
  ]);
  expect(result.drafts[0]?.payload).toEqual({
    cveId: "CVE-1999-0001",
    score: 0.04753,
    percentile: 0.92353,
    scoreDate: "2026-12-23",
    modelVersion: "v2026.06.15",
  });
  expect(result.cursor).toEqual({ scoreDate: "2026-12-23", modelVersion: "v2026.06.15" });
  expect(result.validators.etag).toBe('"abc"');
});

test("an unchanged file costs one 304 and changes nothing", async () => {
  const result = await sync(new Response(null, { status: 304 }));
  // Without stored validators a 304 is still "not modified" to the fetch layer.
  expect(result.drafts).toEqual([]);
  expect(result.cursor).toBeUndefined();
});

test("leaves out bad rows and records them", async () => {
  const rows = [
    "CVE-2026-10001,0.5,0.9",
    "CVE-2026-10002,,0.9",
    "CVE-2026-10003,1.5,0.9",
    "unicorn,0.5,0.9",
    "CVE-2026-10004,4e-05,0.1",
  ];
  const result = await sync(gzipped([HEADER, COLUMNS, ...rows].join("\r\n")));
  expect(result.error).toBeUndefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual(["CVE-2026-10001", "CVE-2026-10004"]);
  expect(result.skips.map((s) => s.key)).toEqual(["CVE-2026-10002", "CVE-2026-10003", "line-6"]);
});

describe("a broken download fails the Sync without quoting upstream text", () => {
  const badRows = Array.from({ length: MAX_EPSS_BAD_ROWS + 1 }, () => "unicorn").join("\n");
  const cutShort = Bun.gzipSync(new TextEncoder().encode(csv)).slice(0, -12);
  test.each([
    ["not gzip", new Response("unicorn")],
    ["cut short", new Response(cutShort)],
    ["no header", gzipped("unicorn")],
    ["an impossible date", gzipped(csv.replace("2026-12-23", "2026-13-45"))],
    ["other columns", gzipped(`${HEADER}\nunicorn,epss\n`)],
    ["no rows", gzipped(`${HEADER}\n${COLUMNS}\n`)],
    ["too many bad rows", gzipped(`${csv}${badRows}`)],
  ])("%s", async (_, response) => {
    const result = await sync(response);
    expect((result.error as SourceFetchError).failure).toBe("invalid-response");
    expect((result.error as Error).message).not.toContain("unicorn");
    expect(result.cursor).toBeUndefined();
  });
});
