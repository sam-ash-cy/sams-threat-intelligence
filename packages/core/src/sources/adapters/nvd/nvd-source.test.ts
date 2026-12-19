import { describe, expect, test } from "bun:test";
import { type FakeRoute, jsonResponse, syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import emptyPage from "./fixtures/cves-empty.json" with { type: "json" };
import page1 from "./fixtures/cves-page-1.json" with { type: "json" };
import page2 from "./fixtures/cves-page-2.json" with { type: "json" };
import {
  formatNvdDate,
  NVD_MAX_WINDOW_DAYS,
  NVD_WINDOW_OVERLAP_MS,
  nvdCvesUrl,
  nvdLastModifiedWindows,
  nvdSource,
} from "./nvd-source.ts";

const NOW = new Date("2026-12-19T12:00:00.000Z");
const DAY_MS = 86_400_000;
const FIRST_FROM = new Date(NOW.getTime() - 365 * DAY_MS);
const firstWindows = nvdLastModifiedWindows(FIRST_FROM, NOW);

/** Routes for a first Sync: the first window has two pages, the rest are empty. */
function firstSyncRoutes(overrides: Record<string, FakeRoute> = {}): Record<string, FakeRoute> {
  const routes: Record<string, FakeRoute> = {};
  for (const window of firstWindows) routes[nvdCvesUrl(window, 0)] = jsonResponse(emptyPage);
  const [first] = firstWindows;
  if (first === undefined) throw new Error("no windows");
  routes[nvdCvesUrl(first, 0)] = jsonResponse(page1);
  routes[nvdCvesUrl(first, 2)] = jsonResponse(page2);
  return { ...routes, ...overrides };
}

test("is a well-formed Source with NVD's required notice (ADR-0014)", () => {
  expect(() => checkSourceDefinition(nvdSource)).not.toThrow();
  expect(nvdSource.attribution.notice).toContain("not endorsed or certified by the NVD");
  expect(nvdSource.key).toBe("optional");
});

describe("last-modified windows", () => {
  test("a year splits into windows of at most 120 days, back to back, ending now", () => {
    expect(firstWindows).toHaveLength(4);
    expect(firstWindows[0]?.start).toEqual(FIRST_FROM);
    expect(firstWindows.at(-1)?.end).toEqual(NOW);
    for (const [i, window] of firstWindows.entries()) {
      expect(window.end.getTime() - window.start.getTime()).toBeLessThanOrEqual(
        NVD_MAX_WINDOW_DAYS * DAY_MS,
      );
      if (i > 0) expect(window.start).toEqual(firstWindows[i - 1]?.end ?? new Date(0));
    }
  });

  test("exactly 120 days is one window; nothing to ask for is no window", () => {
    const from = new Date(NOW.getTime() - 120 * DAY_MS);
    expect(nvdLastModifiedWindows(from, NOW)).toEqual([{ start: from, end: NOW }]);
    expect(nvdLastModifiedWindows(NOW, NOW)).toEqual([]);
    expect(nvdLastModifiedWindows(new Date(NOW.getTime() + 1), NOW)).toEqual([]);
  });

  test("dates are sent with an explicit UTC offset, as NVD documents", () => {
    expect(formatNvdDate(NOW)).toBe("2026-12-19T12:00:00.000+00:00");
    const url = new URL(nvdCvesUrl({ start: FIRST_FROM, end: NOW }, 2000));
    expect(url.host).toBe("services.nvd.nist.gov");
    expect(url.searchParams.get("lastModEndDate")).toBe("2026-12-19T12:00:00.000+00:00");
    expect(url.searchParams.get("startIndex")).toBe("2000");
    expect(url.searchParams.get("resultsPerPage")).toBe("1000");
  });
});

describe("a first Sync", () => {
  test("pages through every window, yields each CVE and returns now as the cursor", async () => {
    const result = await syncSourceWithFakes(nvdSource, { routes: firstSyncRoutes(), now: NOW });
    expect(result.error).toBeUndefined();
    expect(result.drafts.map((d) => d.externalId)).toEqual([
      "CVE-2026-10001",
      "CVE-2004-0001",
      "CVE-2026-10003",
    ]);
    expect(result.drafts.every((d) => d.sourceId === "nvd")).toBeTrue();
    expect(result.drafts[0]?.payload).toEqual(page1.vulnerabilities[0]);
    // NVD's timestamps have no zone and are UTC.
    expect(result.drafts[0]?.modifiedAt).toEqual(new Date("2026-12-01T09:12:44.020Z"));
    expect(result.cursor).toEqual({ lastModifiedUntil: NOW.toISOString() });
    expect(result.calls).toHaveLength(5);
  });

  test("without a key: one request every 6 seconds and no apiKey header", async () => {
    const result = await syncSourceWithFakes(nvdSource, { routes: firstSyncRoutes(), now: NOW });
    expect(result.sentAtMs).toEqual([0, 6_000, 12_000, 18_000, 24_000]);
    expect(result.calls.every((c) => c.headers.get("apikey") === null)).toBeTrue();
  });

  test("with a key: the faster limit, and the key only in the apiKey header", async () => {
    const result = await syncSourceWithFakes(nvdSource, {
      routes: firstSyncRoutes(),
      now: NOW,
      key: "nvd-test-key",
    });
    expect(result.error).toBeUndefined();
    expect(result.elapsedMs).toBe(0);
    for (const call of result.calls) {
      expect(call.headers.get("apikey")).toBe("nvd-test-key");
      expect(call.url).not.toContain("nvd-test-key");
    }
  });

  test("nothing changed: no drafts, and the cursor still moves to now", async () => {
    const routes: Record<string, FakeRoute> = {};
    for (const window of firstWindows) routes[nvdCvesUrl(window, 0)] = jsonResponse(emptyPage);
    const result = await syncSourceWithFakes(nvdSource, { routes, now: NOW });
    expect(result.drafts).toEqual([]);
    expect(result.cursor).toEqual({ lastModifiedUntil: NOW.toISOString() });
  });

  test("an unreadable cursor is treated as a first Sync", async () => {
    const result = await syncSourceWithFakes(nvdSource, {
      routes: firstSyncRoutes(),
      now: NOW,
      cursor: { since: "yesterday" },
    });
    expect(result.error).toBeUndefined();
    expect(result.calls).toHaveLength(5);
  });
});

test("a later Sync starts an hour before the saved cursor, in one window", async () => {
  const saved = new Date(NOW.getTime() - 2 * DAY_MS);
  const window = { start: new Date(saved.getTime() - NVD_WINDOW_OVERLAP_MS), end: NOW };
  const result = await syncSourceWithFakes(nvdSource, {
    routes: { [nvdCvesUrl(window, 0)]: jsonResponse(page2) },
    cursor: { lastModifiedUntil: saved.toISOString() },
    now: NOW,
  });
  // page-2 claims startIndex 2, so asking for index 0 must not accept it.
  expect(result.error).toBeInstanceOf(SourceFetchError);
  const fixed = { ...page2, startIndex: 0, totalResults: 1 };
  const ok = await syncSourceWithFakes(nvdSource, {
    routes: { [nvdCvesUrl(window, 0)]: jsonResponse(fixed) },
    cursor: { lastModifiedUntil: saved.toISOString() },
    now: NOW,
  });
  expect(ok.drafts.map((d) => d.externalId)).toEqual(["CVE-2026-10003"]);
  expect(ok.cursor).toEqual({ lastModifiedUntil: NOW.toISOString() });
});

test("when the window shrinks while paging, steps back so no CVE is skipped", async () => {
  // Window of 3 CVEs. After page 1 (indices 0-1), CVE-2004-0001 is modified
  // and leaves the window, so CVE-2026-10003 moves from index 2 to index 1.
  const [first] = firstWindows;
  if (first === undefined) throw new Error("no windows");
  const [a, , c] = [...page1.vulnerabilities, ...page2.vulnerabilities];
  const shrunk = { ...page2, startIndex: 1, totalResults: 2, vulnerabilities: [c] };
  const result = await syncSourceWithFakes(nvdSource, {
    routes: firstSyncRoutes({
      [nvdCvesUrl(first, 2)]: jsonResponse({
        ...page2,
        startIndex: 2,
        totalResults: 2,
        vulnerabilities: [],
      }),
      [nvdCvesUrl(first, 1)]: jsonResponse(shrunk),
    }),
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(a).toBeDefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual([
    "CVE-2026-10001",
    "CVE-2004-0001",
    "CVE-2026-10003",
  ]);
  expect(result.calls.map((call) => new URL(call.url).searchParams.get("startIndex"))).toEqual([
    "0",
    "2",
    "1",
    "0",
    "0",
    "0",
  ]);
});

describe("rate limits", () => {
  test("a 403 after a finished window keeps that window's cursor and records", async () => {
    const [first, second] = firstWindows;
    if (first === undefined || second === undefined) throw new Error("no second window");
    const result = await syncSourceWithFakes(nvdSource, {
      routes: firstSyncRoutes({ [nvdCvesUrl(second, 0)]: new Response("", { status: 403 }) }),
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts).toHaveLength(3);
    expect(result.cursor).toEqual({ lastModifiedUntil: first.end.toISOString() });
  });

  test("a 403 before any window finishes fails the Sync as rate-limited", async () => {
    const [first] = firstWindows;
    if (first === undefined) throw new Error("no windows");
    const result = await syncSourceWithFakes(nvdSource, {
      routes: firstSyncRoutes({ [nvdCvesUrl(first, 2)]: new Response("", { status: 403 }) }),
      now: NOW,
    });
    expect(result.error).toBeInstanceOf(SourceFetchError);
    expect((result.error as SourceFetchError).failure).toBe("rate-limited");
    expect((result.error as SourceFetchError).message).not.toContain("?");
    expect(result.drafts).toHaveLength(2);
    expect(result.cursor).toBeUndefined();
  });

  test("a 429 with Retry-After is waited out by the fetch layer", async () => {
    const [first] = firstWindows;
    if (first === undefined) throw new Error("no windows");
    const result = await syncSourceWithFakes(nvdSource, {
      routes: firstSyncRoutes({
        [nvdCvesUrl(first, 0)]: [
          new Response("", { status: 429, headers: { "retry-after": "30" } }),
          jsonResponse(page1),
        ],
      }),
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts).toHaveLength(3);
    expect(result.sentAtMs[1]).toBe(30_000);
  });
});

describe("malformed responses fail the Sync without quoting upstream text", () => {
  const [first] = firstWindows;
  if (first === undefined) throw new Error("no windows");
  test.each([
    ["not JSON", new Response("<html>maintenance</html>", { status: 200 })],
    ["no page counts", jsonResponse({ vulnerabilities: [] })],
    ["a list that is not a list", jsonResponse({ ...emptyPage, vulnerabilities: {} })],
    [
      "a CVE ID of the wrong form",
      jsonResponse({
        ...page1,
        vulnerabilities: [{ cve: { ...page1.vulnerabilities[0]?.cve, id: "<script>" } }],
      }),
    ],
    [
      "a bad timestamp",
      jsonResponse({
        ...page1,
        vulnerabilities: [
          { cve: { ...page1.vulnerabilities[0]?.cve, lastModified: "last Tuesday" } },
        ],
      }),
    ],
    ["an empty page before the last result", jsonResponse({ ...emptyPage, totalResults: 5 })],
  ])("%s", async (_, response) => {
    const result = await syncSourceWithFakes(nvdSource, {
      routes: firstSyncRoutes({ [nvdCvesUrl(first, 0)]: response }),
      now: NOW,
    });
    expect(result.error).toBeInstanceOf(SourceFetchError);
    expect((result.error as SourceFetchError).failure).toBe("invalid-response");
    expect((result.error as Error).message).not.toMatch(/script|maintenance|Tuesday/);
    expect(result.cursor).toBeUndefined();
  });

  test("a window that never ends is cut off", async () => {
    // Every page claims one more result is coming.
    const endless = (index: number) =>
      jsonResponse({ ...page2, startIndex: index, totalResults: index + 2 });
    const routes: Record<string, FakeRoute> = {};
    for (let i = 0; i <= 1000; i += 1) routes[nvdCvesUrl(first, i)] = endless(i);
    const result = await syncSourceWithFakes(nvdSource, { routes, now: NOW, key: "k" });
    expect((result.error as SourceFetchError).failure).toBe("invalid-response");
    expect(result.calls).toHaveLength(1000);
  });
});
