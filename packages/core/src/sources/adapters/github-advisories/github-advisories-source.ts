import { z } from "zod";
import { parseRetryAfter } from "../../parse-retry-after.ts";
import type { Source, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { isRateLimitError, readResponseShape } from "../read-response-shape.ts";

/**
 * GitHub Advisories: the global security advisories REST API (ADR-0006). It
 * has reviewed advisories for package ecosystems (npm, pip, Composer...),
 * with the affected package names and version ranges.
 *
 * Each Sync asks for reviewed advisories updated since the cursor, oldest
 * first, 100 a page, following the `after` cursor in the Link header:
 *
 *   GET https://api.github.com/advisories?type=reviewed&sort=updated
 *       &direction=asc&per_page=100&updated=>=<time>[&after=<cursor>]
 *
 * Unreviewed advisories (copies of NVD records, without package data) and
 * malware are left out: NVD and the CVE List cover the first, and the second
 * is not a vulnerability. The first Sync goes back 365 days (ADR-0008).
 *
 * Rate limits (ADR-0010, ADR-0025): without a token GitHub allows 60 requests
 * an hour, so a Sync reads at most 40 pages and saves the paging cursor, and
 * the next one carries on from that page. `GITHUB_TOKEN` (any token, no scopes) raises that to 5,000 an hour.
 * GitHub refuses with 403 or 429 and `x-ratelimit-remaining: 0` or
 * `Retry-After`. Then the Sync keeps the pages it finished and stops; it fails
 * only if it finished none.
 */

export const GITHUB_ADVISORIES_SOURCE_ID = "github-advisories";
export const GITHUB_API_HOST = "api.github.com";
const ADVISORIES_URL = `https://${GITHUB_API_HOST}/advisories`;
/** The REST API version these requests and fixtures were written against. */
export const GITHUB_API_VERSION = "2026-03-10";

export const GITHUB_PAGE_SIZE = 100;
/** Pages per Sync without a token: under 60 an hour, with room for retries. */
export const GITHUB_PAGES_PER_SYNC_WITHOUT_TOKEN = 40;
/** Pages per Sync with a token: 100,000 advisories, well under 5,000 requests an hour. */
export const GITHUB_PAGES_PER_SYNC_WITH_TOKEN = 1000;
const FIRST_SYNC_DAYS = 365;

const advisorySchema = z.looseObject({
  ghsa_id: z.string().regex(/^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/),
  updated_at: z.iso.datetime({ offset: true }),
});

const pageSchema = z.array(advisorySchema);

/** GitHub's paging cursors are short base64; anything else is not followed. */
const pagingCursorSchema = z.string().regex(/^[A-Za-z0-9+/=_-]{1,512}$/);

/**
 * Where the next Sync starts: advisories updated since `updatedSince`, and,
 * when the last Sync stopped part way through that list, the `after` paging
 * cursor to carry on from.
 */
const cursorSchema = z.object({
  updatedSince: z.iso.datetime(),
  after: pagingCursorSchema.optional(),
});

export function githubAdvisoriesUrl(updatedSince: string, after?: string): string {
  const url = new URL(ADVISORIES_URL);
  url.searchParams.set("type", "reviewed");
  url.searchParams.set("sort", "updated");
  url.searchParams.set("direction", "asc");
  url.searchParams.set("per_page", String(GITHUB_PAGE_SIZE));
  url.searchParams.set("updated", `>=${updatedSince}`);
  if (after !== undefined) url.searchParams.set("after", after);
  return url.href;
}

/**
 * The `after` cursor of the Link header's rel="next" URL, or null on the last
 * page. Only the cursor is taken: the next URL is rebuilt by us, so the
 * header can never send a request elsewhere.
 */
export function nextPageCursor(link: string | null): string | null {
  if (link === null) return null;
  for (const part of link.split(",")) {
    const match = /^\s*<([^>]*)>\s*;(.*)$/.exec(part);
    if (match === null || !/\brel="?next"?/.test(match[2] ?? "")) continue;
    let after: string | null = null;
    try {
      // Read the raw value: URLSearchParams would turn a base64 "+" into a space.
      const raw = new URL(match[1] ?? "").search
        .slice(1)
        .split("&")
        .find((pair) => pair.startsWith("after="));
      if (raw !== undefined) after = decodeURIComponent(raw.slice("after=".length));
    } catch {
      after = null;
    }
    const checked = pagingCursorSchema.safeParse(after);
    if (!checked.success) {
      throw new SourceFetchError(
        "invalid-response",
        `${GITHUB_API_HOST} sent a next-page link without a usable cursor`,
      );
    }
    return checked.data;
  }
  return null;
}

/** A 403 that is GitHub's rate limit, as opposed to a refusal for another reason. */
function rateLimitFrom403(headers: Headers, url: string, now: Date): SourceFetchError | undefined {
  const retryAfter = parseRetryAfter(headers.get("retry-after"), now);
  const exhausted = headers.get("x-ratelimit-remaining") === "0";
  if (retryAfter === undefined && !exhausted) return undefined;
  const reset = Number(headers.get("x-ratelimit-reset"));
  const untilReset =
    Number.isFinite(reset) && reset > 0 ? Math.max(0, reset * 1000 - now.getTime()) : undefined;
  const wait = retryAfter ?? untilReset;
  return new SourceFetchError(
    "rate-limited",
    `${describeUrlForErrors(url)} answered 403 for its rate limit` +
      (wait === undefined ? "" : `, asking to wait ${Math.ceil(wait / 1000)} s`),
    { status: 403, ...(wait === undefined ? {} : { retryAfterMs: wait }) },
  );
}

/** GitHub's search syntax takes whole seconds; rounding down never skips anything. */
function toGithubTime(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function newer(a: string, b: string): string {
  return Date.parse(b) > Date.parse(a) ? b : a;
}

export const githubAdvisoriesSource: Source = {
  id: GITHUB_ADVISORIES_SOURCE_ID,
  route: "aggregator",
  key: "optional",
  keyPlacement: { header: "Authorization", scheme: "Bearer" },
  rateLimit: { requests: 50, perSeconds: 3600 },
  rateLimitWithKey: { requests: 4500, perSeconds: 3600 },
  allowedHosts: [GITHUB_API_HOST],
  // Hourly at most, so a keyless Sync always starts with a fresh hour of requests.
  syncIntervalMinutes: 60,
  matchesOn: ["package", "github-repo", "keyword"],
  attribution: {
    name: "GitHub Advisory Database",
    homepage: "https://github.com/advisories",
    termsUrl: "https://github.com/github/advisory-database/blob/main/LICENSE.md",
    licence: "CC BY 4.0",
    recordUrl: (id) => `https://github.com/advisories/${encodeURIComponent(id)}`,
  },
  terms: {
    publisher: "GitHub",
    homeUrl: "https://github.com/advisories",
    termsUrl: "https://github.com/github/advisory-database/blob/main/LICENSE.md",
    licence: "CC-BY-4.0",
    attribution: "GitHub Advisory Database, licensed CC BY 4.0.",
    notices: ["Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/"],
    store: "full",
    display: "full",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-20",
    review: "reviewed",
    caveats: "Attribution and a link to the licence are required (ADR-0014).",
  },
  async *sync({ cursor, request, hasKey, now }) {
    const saved = cursorSchema.safeParse(cursor);
    const since = toGithubTime(
      saved.success
        ? new Date(saved.data.updatedSince)
        : new Date(now.getTime() - FIRST_SYNC_DAYS * 86_400_000),
    );
    const maxPages = hasKey
      ? GITHUB_PAGES_PER_SYNC_WITH_TOKEN
      : GITHUB_PAGES_PER_SYNC_WITHOUT_TOKEN;
    let after = saved.success ? saved.data.after : undefined;
    const resuming = after !== undefined;
    let newest = since;
    // Stopped part way (page budget or rate limit): the next Sync asks the same
    // list again from this page, so it never re-reads a page or skips one.
    const carryOn = (from: string | undefined): SyncCursor =>
      from === undefined ? { updatedSince: since } : { updatedSince: since, after: from };

    for (let pages = 0; ; pages += 1) {
      if (pages >= maxPages) return carryOn(after);
      let advisories: z.infer<typeof pageSchema>;
      let next: string | null;
      try {
        const response = await request.fetch(githubAdvisoriesUrl(since, after), {
          headers: {
            accept: "application/vnd.github+json",
            "x-github-api-version": GITHUB_API_VERSION,
          },
          acceptStatuses: [200, 403, ...(resuming && pages === 0 ? [400, 422] : [])],
        });
        if (response.status === 400 || response.status === 422) {
          // The saved paging cursor is no longer accepted: read the list from its start.
          after = undefined;
          continue;
        }
        if (response.status === 403) {
          throw (
            rateLimitFrom403(response.headers, response.url, now) ??
            new SourceFetchError(
              "http-status",
              `${describeUrlForErrors(response.url)} answered 403`,
              {
                status: 403,
              },
            )
          );
        }
        advisories = readResponseShape(response, pageSchema, "a list of GitHub advisories");
        next = nextPageCursor(response.headers.get("link"));
      } catch (error) {
        // Rate-limited part way: keep the pages finished; the next Sync goes on from there.
        if (isRateLimitError(error) && pages > 0) return carryOn(after);
        throw error;
      }
      for (const advisory of advisories) {
        newest = newer(newest, advisory.updated_at);
        yield {
          sourceId: GITHUB_ADVISORIES_SOURCE_ID,
          externalId: advisory.ghsa_id,
          payload: advisory,
          modifiedAt: new Date(advisory.updated_at),
        };
      }
      if (next === null) break;
      after = next;
    }
    // The whole list is read. Asking from the newest `updated_at` seen repeats
    // advisories updated in that same second, which are stored once; it never
    // skips one.
    const finished: SyncCursor = { updatedSince: new Date(newest).toISOString() };
    return finished;
  },
};
