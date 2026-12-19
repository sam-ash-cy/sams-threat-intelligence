import type { Secret } from "../config/secret.ts";
import {
  fetchWithSsrfGuard,
  type GuardedResponse,
  type SsrfGuardOptions,
} from "./fetch-with-ssrf-guard.ts";
import { parseRetryAfter } from "./parse-retry-after.ts";
import type { SourceKeyPlacement } from "./source.ts";
import { describeUrlForErrors, SourceFetchError } from "./source-fetch-error.ts";
import type { SourceRateLimiter } from "./source-rate-limiter.ts";
import type { SyncClock } from "./sync-clock.ts";

/**
 * The fetch a Source receives in `sync()` (ADR-0013 `request`). On top of the
 * SSRF guard it adds, for every adapter alike:
 *   - the Source's rate limit, waited for before each request;
 *   - retries with exponential backoff for timeouts, network faults and
 *     502/503/504, and for 429/503 waiting as long as Retry-After asks, up to
 *     a cap (a longer wait fails the Sync rather than stall the worker);
 *   - ETag / Last-Modified for a request marked `conditional`, so an unchanged
 *     Source costs one small 304 (ADR-0008);
 *   - the API key, added as a header the adapter never sees (ADR-0010).
 */

export interface SourceRequestOptions {
  readonly method?: "GET" | "POST";
  readonly headers?: Readonly<Record<string, string>>;
  /** Sent as JSON with a JSON content type. */
  readonly json?: unknown;
  /**
   * Send the stored ETag / Last-Modified and keep the new ones. One URL per
   * Source: the runner stores a single pair per Source (`sync_cursors`).
   */
  readonly conditional?: boolean;
  /**
   * With `conditional`, do not send the stored validators this time, so the
   * full body comes back, but still keep the new ones it carries. For a Source
   * whose last answer no longer covers what it needs (Wordfence after a
   * Catalog change).
   */
  readonly skipStoredValidators?: boolean;
  /** Statuses returned instead of failing. Default: any 2xx, and 304 when conditional. */
  readonly acceptStatuses?: readonly number[];
  /**
   * Read a 2xx body with `bodyChunks()` as it arrives, instead of buffering it
   * for `text()` / `json()`. For a response too large to hold whole. The size
   * limit and timeout still apply; a failure while reading is not retried.
   */
  readonly stream?: boolean;
}

export interface SourceResponse {
  readonly status: number;
  readonly url: string;
  readonly headers: Headers;
  /** True for a 304 to a conditional request: nothing changed since the last Sync. */
  readonly notModified: boolean;
  text(): string;
  /**
   * The raw body, for binary downloads such as zip files. Optional so that a
   * test fake written as an object literal need not provide it; the real fetch
   * layer always does.
   */
  bytes?(): Uint8Array;
  /** Parses the body as JSON; a body that is not JSON fails as "invalid-response". */
  json(): unknown;
  /**
   * The body's bytes in order: as they arrive for a `stream` request, else
   * the buffered body as one chunk. Read it once.
   */
  bodyChunks(): AsyncIterable<Uint8Array>;
  /** Stops reading a streamed body that is not wanted. Harmless otherwise. */
  discardBody(): Promise<void>;
}

export interface ConditionalFetch {
  fetch(url: string, options?: SourceRequestOptions): Promise<SourceResponse>;
}

export interface ConditionalValidators {
  readonly etag: string | null;
  readonly lastModified: string | null;
}

export interface RetryPolicy {
  /** Retries after the first attempt. */
  readonly maxRetries: number;
  /** First backoff; doubles on each retry. */
  readonly baseDelayMs: number;
  /** A Retry-After longer than this fails the request instead of waiting. */
  readonly maxRetryWaitMs: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  baseDelayMs: 1000,
  maxRetryWaitMs: 120_000,
};

export interface ConditionalFetchOptions {
  readonly allowedHosts: readonly string[];
  readonly guard: Omit<SsrfGuardOptions, "allowedHosts">;
  readonly limiter: SourceRateLimiter;
  readonly clock: SyncClock;
  readonly key: Secret | null;
  readonly keyPlacement: SourceKeyPlacement | undefined;
  /** The ETag / Last-Modified saved by the last successful Sync. */
  readonly validators: ConditionalValidators;
  readonly retry?: RetryPolicy;
}

export interface ConditionalFetchSession {
  readonly request: ConditionalFetch;
  /** Validators to save if this Sync succeeds. */
  validators(): ConditionalValidators;
  /** Requests sent so far, retries included. */
  requestCount(): number;
}

const decoder = new TextDecoder();

function toSourceResponse(response: GuardedResponse, notModified: boolean): SourceResponse {
  const { stream } = response;
  const buffered = () => {
    if (stream !== undefined) {
      throw new Error("This response is streamed: read it with bodyChunks()");
    }
    return response.body;
  };
  return {
    status: response.status,
    url: response.url,
    headers: response.headers,
    notModified,
    bodyChunks:
      stream === undefined
        ? async function* () {
            yield response.body;
          }
        : () => stream.chunks(),
    discardBody: async () => {
      await stream?.cancel();
    },
    text: () => decoder.decode(buffered()),
    bytes: () => buffered().slice(),
    json: () => {
      const body = buffered();
      try {
        return JSON.parse(decoder.decode(body)) as unknown;
      } catch (cause) {
        throw new SourceFetchError(
          "invalid-response",
          `Response from ${describeUrlForErrors(response.url)} is not valid JSON`,
          { cause },
        );
      }
    },
  };
}

export function createConditionalFetch(options: ConditionalFetchOptions): ConditionalFetchSession {
  const retry = options.retry ?? DEFAULT_RETRY_POLICY;
  let validators = options.validators;
  let sent = 0;

  const keyHeader =
    options.key !== null && options.keyPlacement !== undefined ? options.keyPlacement : undefined;

  async function fetchOnce(url: string, request: SourceRequestOptions): Promise<GuardedResponse> {
    const headers: Record<string, string> = { ...request.headers };
    let body: string | undefined;
    if (request.json !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(request.json);
    }
    if (request.conditional === true && request.skipStoredValidators !== true) {
      if (validators.etag !== null) headers["if-none-match"] = validators.etag;
      if (validators.lastModified !== null) headers["if-modified-since"] = validators.lastModified;
    }
    const sensitiveHeaders: string[] = [];
    if (keyHeader !== undefined && options.key !== null) {
      // The only place a Source key is revealed (ADR-0022).
      const secret = options.key.reveal();
      headers[keyHeader.header] =
        keyHeader.scheme === undefined ? secret : `${keyHeader.scheme} ${secret}`;
      sensitiveHeaders.push(keyHeader.header);
    }
    await options.limiter.waitForTurn();
    sent += 1;
    return fetchWithSsrfGuard(
      url,
      {
        method: request.method ?? (body === undefined ? "GET" : "POST"),
        headers,
        sensitiveHeaders,
        ...(request.stream === true ? { streamBody: true } : {}),
        ...(body === undefined ? {} : { body }),
      },
      { ...options.guard, allowedHosts: options.allowedHosts },
    );
  }

  async function fetchWithRetries(
    url: string,
    request: SourceRequestOptions = {},
  ): Promise<SourceResponse> {
    const accepted = (status: number) =>
      request.acceptStatuses !== undefined
        ? request.acceptStatuses.includes(status)
        : (status >= 200 && status < 300) || (request.conditional === true && status === 304);

    for (let attempt = 0; ; attempt += 1) {
      const backoff = retry.baseDelayMs * 2 ** attempt;
      let response: GuardedResponse;
      try {
        response = await fetchOnce(url, request);
      } catch (error) {
        if (!(error instanceof SourceFetchError)) throw error;
        if (!error.retryable || attempt >= retry.maxRetries) throw error;
        await options.clock.sleep(backoff);
        continue;
      }

      if (accepted(response.status)) {
        const notModified = request.conditional === true && response.status === 304;
        if (request.conditional === true && !notModified) {
          validators = {
            etag: response.headers.get("etag"),
            lastModified: response.headers.get("last-modified"),
          };
        }
        return toSourceResponse(response, notModified);
      }
      // Not wanted: stop a streamed body so its connection and timer end now.
      await response.stream?.cancel();

      const where = describeUrlForErrors(response.url);
      if (response.status === 429 || response.status === 503) {
        const now = options.clock.now();
        const asked = parseRetryAfter(response.headers.get("retry-after"), now);
        if ((asked !== undefined && asked > retry.maxRetryWaitMs) || attempt >= retry.maxRetries) {
          throw new SourceFetchError(
            "rate-limited",
            `${where} answered ${response.status}` +
              (asked === undefined ? "" : `, asking to wait ${Math.ceil(asked / 1000)} s`),
            { status: response.status, ...(asked === undefined ? {} : { retryAfterMs: asked }) },
          );
        }
        // Hold back every request to this Source, not only this one.
        options.limiter.pauseUntil(new Date(now.getTime() + (asked ?? backoff)));
        continue;
      }

      const failure = new SourceFetchError("http-status", `${where} answered ${response.status}`, {
        status: response.status,
      });
      if (!failure.retryable || attempt >= retry.maxRetries) throw failure;
      await options.clock.sleep(backoff);
    }
  }

  return {
    request: { fetch: fetchWithRetries },
    validators: () => validators,
    requestCount: () => sent,
  };
}
