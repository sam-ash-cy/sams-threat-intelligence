import { z } from "zod";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import type { ConditionalFetch } from "../../conditional-fetch.ts";
import type { Source, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { isRateLimitError, readResponseShape } from "../read-response-shape.ts";

/**
 * NVD, the US National Vulnerability Database: CVE API 2.0 (ADR-0006,
 * ADR-0018). It adds CVSS scores and CPEs to CVEs, when NVD gets to them.
 *
 * Each Sync asks for every CVE whose last-modified date falls between the
 * cursor and now, in windows of at most 120 days (NVD's limit), each paged
 * with `startIndex`. The first Sync goes back 365 days (ADR-0008).
 *
 *   GET https://services.nvd.nist.gov/rest/json/cves/2.0
 *       ?lastModStartDate=…&lastModEndDate=…&startIndex=…&resultsPerPage=2000
 *
 * Rate limits (ADR-0010, ADR-0025): without a key, one request every 6 s,
 * which NVD asks for and which keeps within its 5 per 30 s. `NVD_API_KEY`,
 * sent in the `apiKey` header by the fetch layer, raises it to 50 per 30 s.
 * NVD answers 403 when the limit is passed anyway (another client on the same
 * address, say). Then the Sync keeps the windows it finished and stops; it
 * fails only if it finished none.
 */

export const NVD_SOURCE_ID = "nvd";
export const NVD_HOST = "services.nvd.nist.gov";
const NVD_CVES_URL = `https://${NVD_HOST}/rest/json/cves/2.0`;

const DAY_MS = 86_400_000;
/** NVD refuses a last-modified range longer than this. */
export const NVD_MAX_WINDOW_DAYS = 120;
/**
 * Results per page. NVD allows 2,000, but a page of heavy records (Linux
 * kernel CVEs with long configuration lists) can pass the runner's 20 MiB
 * response limit; 1,000 keeps well under it.
 */
export const NVD_PAGE_SIZE = 1000;
const FIRST_SYNC_DAYS = 365;
/**
 * Each Sync starts this far before the last one ended, because NVD can show a
 * change a little after its last-modified time. Records seen twice are stored
 * once.
 */
export const NVD_WINDOW_OVERLAP_MS = 60 * 60_000;
/** A runaway guard: 1,000,000 CVEs changed in one window is not a real answer. */
const MAX_PAGES_PER_WINDOW = 1000;

/** NVD's timestamps, e.g. "2026-12-18T15:15:41.110"; UTC when no zone is given. */
const nvdTimestamp = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})?$/);

const vulnerabilitySchema = z.looseObject({
  cve: z.looseObject({
    id: z.string().regex(/^CVE-\d{4}-\d{4,}$/),
    published: nvdTimestamp,
    lastModified: nvdTimestamp,
  }),
});

const pageSchema = z.looseObject({
  resultsPerPage: z.number().int().nonnegative(),
  startIndex: z.number().int().nonnegative(),
  totalResults: z.number().int().nonnegative(),
  // NVD leaves the list out altogether when nothing matched.
  vulnerabilities: z.array(vulnerabilitySchema).default([]),
});

const cursorSchema = z.object({ lastModifiedUntil: z.iso.datetime() });

export interface NvdWindow {
  readonly start: Date;
  readonly end: Date;
}

/** Splits [from, until) into back-to-back windows of at most 120 days. */
export function nvdLastModifiedWindows(from: Date, until: Date): NvdWindow[] {
  const windows: NvdWindow[] = [];
  const maxMs = NVD_MAX_WINDOW_DAYS * DAY_MS;
  for (let start = from.getTime(); start < until.getTime(); start += maxMs) {
    windows.push({
      start: new Date(start),
      end: new Date(Math.min(start + maxMs, until.getTime())),
    });
  }
  return windows;
}

/** NVD's date format, extended ISO-8601 with an explicit UTC offset. */
export function formatNvdDate(date: Date): string {
  return date.toISOString().replace("Z", "+00:00");
}

export function nvdCvesUrl(window: NvdWindow, startIndex: number): string {
  const url = new URL(NVD_CVES_URL);
  url.searchParams.set("lastModStartDate", formatNvdDate(window.start));
  url.searchParams.set("lastModEndDate", formatNvdDate(window.end));
  url.searchParams.set("startIndex", String(startIndex));
  url.searchParams.set("resultsPerPage", String(NVD_PAGE_SIZE));
  return url.href;
}

function parseNvdTimestamp(value: string): Date {
  return new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`);
}

async function fetchNvdPage(request: ConditionalFetch, url: string) {
  const response = await request.fetch(url, { acceptStatuses: [200, 403] });
  if (response.status === 403) {
    throw new SourceFetchError(
      "rate-limited",
      `${describeUrlForErrors(response.url)} answered 403, which NVD sends when its rate limit is passed`,
      { status: 403 },
    );
  }
  return readResponseShape(response, pageSchema, "an NVD CVE API 2.0 page");
}

/**
 * Yields every CVE modified in one window, page by page.
 *
 * NVD pages by position, and the window can shrink while we page: a CVE
 * modified meanwhile leaves it (its new last-modified time is after the
 * window), and every later CVE moves up a place. When the total drops by d,
 * the CVEs that moved up into pages already read are within d places before
 * the current page, so the adapter steps back by d and reads them again.
 * Records read twice are stored once; the CVE that left is in the next window
 * or the next Sync.
 */
async function* syncNvdWindow(
  request: ConditionalFetch,
  window: NvdWindow,
): AsyncGenerator<SourceRecordDraft, void, void> {
  let startIndex = 0;
  let total: number | undefined;
  for (let pages = 0; ; pages += 1) {
    const url = nvdCvesUrl(window, startIndex);
    if (pages >= MAX_PAGES_PER_WINDOW) {
      throw new SourceFetchError(
        "invalid-response",
        `${describeUrlForErrors(url)} returned more than ${MAX_PAGES_PER_WINDOW} pages for one window`,
      );
    }
    const page = await fetchNvdPage(request, url);
    if (page.startIndex !== startIndex) {
      throw new SourceFetchError(
        "invalid-response",
        `${describeUrlForErrors(url)} answered a different page from the one asked for`,
      );
    }
    for (const vulnerability of page.vulnerabilities) {
      yield {
        sourceId: NVD_SOURCE_ID,
        externalId: vulnerability.cve.id,
        payload: vulnerability,
        modifiedAt: parseNvdTimestamp(vulnerability.cve.lastModified),
      };
    }
    const shrunkBy = total === undefined ? 0 : Math.max(0, total - page.totalResults);
    total = page.totalResults;
    startIndex = Math.max(0, startIndex + page.vulnerabilities.length - shrunkBy);
    if (startIndex >= page.totalResults) return;
    if (page.vulnerabilities.length === 0 && shrunkBy === 0) {
      // More results promised but none sent: stop rather than ask forever.
      throw new SourceFetchError(
        "invalid-response",
        `${describeUrlForErrors(url)} sent an empty page before the last result`,
      );
    }
  }
}

export const nvdSource: Source = {
  id: NVD_SOURCE_ID,
  route: "aggregator",
  key: "optional",
  keyPlacement: { header: "apiKey" },
  rateLimit: { requests: 1, perSeconds: 6 },
  rateLimitWithKey: { requests: 50, perSeconds: 30 },
  allowedHosts: [NVD_HOST],
  // Its CPEs; the keyword tier reads the text of every CVE it stores.
  matchesOn: ["cpe", "keyword"],
  attribution: {
    name: "NVD",
    homepage: "https://nvd.nist.gov/",
    termsUrl: "https://nvd.nist.gov/developers/terms-of-use",
    recordUrl: (id) => `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(id)}`,
    notice: "This product uses the NVD API but is not endorsed or certified by the NVD.",
  },
  terms: {
    publisher: "NIST National Vulnerability Database",
    homeUrl: "https://nvd.nist.gov/",
    termsUrl: "https://nvd.nist.gov/developers/terms-of-use",
    licence: "custom",
    attribution: "Vulnerability data from the National Vulnerability Database (NVD).",
    notices: ["This product uses the NVD API but is not endorsed or certified by the NVD."],
    store: "full",
    display: "full",
    redistribute: "unknown",
    commercial: "unknown",
    logos: "not-allowed",
    reviewedAt: "2026-12-20",
    review: "needs-review",
    caveats:
      "The terms ask for the not-endorsed notice (ADR-0014). Whether the data may be redistributed or used commercially is not confirmed; the NVD name must not imply endorsement.",
  },
  async *sync({ cursor, request, now }) {
    const saved = cursorSchema.safeParse(cursor);
    const from = saved.success
      ? new Date(new Date(saved.data.lastModifiedUntil).getTime() - NVD_WINDOW_OVERLAP_MS)
      : new Date(now.getTime() - FIRST_SYNC_DAYS * DAY_MS);
    let finishedUntil: Date | undefined;
    for (const window of nvdLastModifiedWindows(from, now)) {
      try {
        yield* syncNvdWindow(request, window);
      } catch (error) {
        // Rate-limited part way: keep what is finished; the next Sync goes on from there.
        if (isRateLimitError(error) && finishedUntil !== undefined) break;
        throw error;
      }
      finishedUntil = window.end;
    }
    if (finishedUntil === undefined) return undefined;
    const next: SyncCursor = { lastModifiedUntil: finishedUntil.toISOString() };
    return next;
  },
};
