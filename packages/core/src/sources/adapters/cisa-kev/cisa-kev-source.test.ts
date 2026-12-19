import { describe, expect, test } from "bun:test";
import { jsonResponse, syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import { CISA_KEV_URL, cisaKevSource } from "./cisa-kev-source.ts";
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

test("yields one draft per CVE and keeps the catalog version as the cursor", async () => {
  const result = await syncSourceWithFakes(cisaKevSource, {
    routes: { [CISA_KEV_URL]: catalogResponse() },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual([
    "CVE-2026-10001",
    "CVE-2021-44228",
    "CVE-2004-0001",
  ]);
  expect(result.drafts.every((d) => d.sourceId === "cisa-kev" && d.modifiedAt === null)).toBeTrue();
  expect(result.drafts[1]?.payload).toEqual(catalog.vulnerabilities[1]);
  expect(result.cursor).toEqual({
    catalogVersion: "2026.12.18",
    dateReleased: "2026-12-18T19:46:51.5617Z",
  });
  expect(result.validators).toEqual({ etag: ETAG, lastModified: LAST_MODIFIED });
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

test("an empty catalog yields nothing", async () => {
  const result = await syncSourceWithFakes(cisaKevSource, {
    routes: { [CISA_KEV_URL]: catalogResponse({ ...catalog, count: 0, vulnerabilities: [] }) },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.drafts).toEqual([]);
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
  expect(result.drafts).toHaveLength(3);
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
