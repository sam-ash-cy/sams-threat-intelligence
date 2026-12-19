import { describe, expect, test } from "bun:test";
import { jsonResponse, syncSourceWithFakes } from "@sti/testing";
import { cveIdsInLatestKevCatalog } from "../../../merge/latest-kev-catalog.ts";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import { CISA_KEV_CATALOG_LIST_ID, CISA_KEV_URL, cisaKevSource } from "./cisa-kev-source.ts";
import catalog from "./fixtures/known-exploited-vulnerabilities.json" with { type: "json" };

const NOW = new Date("2026-12-19T12:00:00Z");
const ETAG = '"1e895d-662edc5024740"';
const LAST_MODIFIED = "Fri, 18 Dec 2026 19:46:52 GMT";
const catalogResponse = (body: unknown = catalog) =>
  jsonResponse(body, { headers: { etag: ETAG, "last-modified": LAST_MODIFIED } });

test("is a well-formed Source with no key and CISA's licence (ADR-0014)", () => {
  expect(() => checkSourceDefinition(cisaKevSource)).not.toThrow();
  expect(cisaKevSource.key).toBe("none");
  expect(cisaKevSource.attribution.licence).toBe("CC0 1.0");
  expect(new URL(CISA_KEV_URL).host).toBe("www.cisa.gov");
});

const CVE_IDS = ["CVE-2026-10001", "CVE-2021-44228", "CVE-2004-0001"];

test("yields one draft per CVE, then the catalog's CVE list, and keeps the version as the cursor", async () => {
  const result = await syncSourceWithFakes(cisaKevSource, {
    routes: { [CISA_KEV_URL]: catalogResponse() },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual([...CVE_IDS, CISA_KEV_CATALOG_LIST_ID]);
  expect(result.drafts.every((d) => d.sourceId === "cisa-kev" && d.modifiedAt === null)).toBeTrue();
  // CVE records are CISA's entries as they are, so unchanged ones are not rewritten.
  expect(result.drafts[1]?.payload).toEqual(catalog.vulnerabilities[1]);
  expect(result.drafts.at(-1)?.payload).toEqual({
    catalogVersion: "2026.12.18",
    dateReleased: "2026-12-18T19:46:51.5617Z",
    cveIds: CVE_IDS,
  });
  expect(result.cursor).toEqual({
    catalogVersion: "2026.12.18",
    dateReleased: "2026-12-18T19:46:51.5617Z",
  });
  expect(result.validators).toEqual({ etag: ETAG, lastModified: LAST_MODIFIED });
});

describe("a CVE that CISA removes stops counting as Exploited (ADR-0025)", () => {
  const listFrom = (drafts: { externalId: string; payload: unknown }[]) =>
    drafts.find((d) => d.externalId === CISA_KEV_CATALOG_LIST_ID)?.payload;

  test("only CVEs in the latest catalog count, even when CISA keeps the same version", async () => {
    const first = await syncSourceWithFakes(cisaKevSource, {
      routes: { [CISA_KEV_URL]: catalogResponse() },
      now: NOW,
    });
    // A second release the same day drops CVE-2004-0001 and keeps catalogVersion.
    const next = {
      ...catalog,
      dateReleased: "2026-12-18T23:10:00.0000Z",
      count: 2,
      vulnerabilities: catalog.vulnerabilities.filter((v) => v.cveID !== "CVE-2004-0001"),
    };
    const second = await syncSourceWithFakes(cisaKevSource, {
      routes: { [CISA_KEV_URL]: catalogResponse(next) },
      now: NOW,
    });
    expect(second.error).toBeUndefined();
    const firstList = listFrom(first.drafts);
    const latestList = listFrom(second.drafts);
    expect(cveIdsInLatestKevCatalog(firstList).has("CVE-2004-0001")).toBeTrue();
    expect(cveIdsInLatestKevCatalog(latestList).has("CVE-2004-0001")).toBeFalse();
    expect(CVE_IDS.filter((id) => cveIdsInLatestKevCatalog(latestList).has(id))).toEqual([
      "CVE-2026-10001",
      "CVE-2021-44228",
    ]);
  });

  test("the list comes last, so a Sync that stops part way keeps the previous list", async () => {
    const result = await syncSourceWithFakes(cisaKevSource, {
      routes: { [CISA_KEV_URL]: catalogResponse() },
      now: NOW,
    });
    expect(result.drafts.findIndex((d) => d.externalId === CISA_KEV_CATALOG_LIST_ID)).toBe(
      result.drafts.length - 1,
    );
  });

  test.each([
    ["no list yet", undefined],
    ["a list of the wrong shape", { cveIds: "CVE-2026-10001" }],
    ["a CVE record instead of the list", catalog.vulnerabilities[0]],
  ])("%s counts as not Exploited", (_, list) => {
    expect(cveIdsInLatestKevCatalog(list).has("CVE-2026-10001")).toBeFalse();
  });
});

test("an unchanged catalog costs one 304 and changes nothing (ADR-0008)", async () => {
  const result = await syncSourceWithFakes(cisaKevSource, {
    routes: { [CISA_KEV_URL]: new Response(null, { status: 304 }) },
    now: NOW,
    validators: { etag: ETAG, lastModified: LAST_MODIFIED },
  });
  expect(result.error).toBeUndefined();
  expect(result.calls).toHaveLength(1);
  expect(result.calls[0]?.headers.get("if-none-match")).toBe(ETAG);
  expect(result.calls[0]?.headers.get("if-modified-since")).toBe(LAST_MODIFIED);
  expect(result.drafts).toEqual([]);
  expect(result.cursor).toBeUndefined();
});

test("a 429 is waited out by the fetch layer", async () => {
  const result = await syncSourceWithFakes(cisaKevSource, {
    routes: {
      [CISA_KEV_URL]: [
        new Response("", { status: 429, headers: { "retry-after": "5" } }),
        catalogResponse(),
      ],
    },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.drafts).toHaveLength(4);
  expect(result.sentAtMs).toEqual([0, 10_000]); // Retry-After 5 s, then the 10 s rate limit.
});

describe("malformed responses fail the Sync without quoting upstream text", () => {
  const [first] = catalog.vulnerabilities;
  test.each([
    ["not JSON", new Response("<html>unicorn</html>")],
    ["no vulnerabilities", jsonResponse({ ...catalog, vulnerabilities: undefined })],
    [
      "a bad CVE ID",
      jsonResponse({ ...catalog, vulnerabilities: [{ ...first, cveID: "unicorn" }] }),
    ],
    ["an empty catalog", jsonResponse({ ...catalog, count: 0, vulnerabilities: [] })],
    ["a cut-short catalog", jsonResponse({ ...catalog, count: 1500 })],
    ["no count", jsonResponse({ ...catalog, count: undefined })],
    [
      "a bad date added",
      jsonResponse({ ...catalog, vulnerabilities: [{ ...first, dateAdded: "unicorn" }] }),
    ],
  ])("%s", async (_, response) => {
    const result = await syncSourceWithFakes(cisaKevSource, {
      routes: { [CISA_KEV_URL]: response },
      now: NOW,
    });
    expect((result.error as SourceFetchError).failure).toBe("invalid-response");
    expect((result.error as Error).message).not.toContain("unicorn");
    expect(result.drafts).toEqual([]);
  });

  test("a 404 fails as an HTTP error", async () => {
    const result = await syncSourceWithFakes(cisaKevSource, {
      routes: { [CISA_KEV_URL]: new Response("", { status: 404 }) },
      now: NOW,
    });
    expect(result.error).toBeInstanceOf(SourceFetchError);
    expect((result.error as SourceFetchError).status).toBe(404);
  });
});
