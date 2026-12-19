import { checkPublicHttpsUrl } from "../security/check-public-url.ts";
import { isPublicIpAddress } from "../security/is-public-ip-address.ts";
import { describeUrlForErrors, SourceFetchError } from "./source-fetch-error.ts";

/**
 * The one way the server fetches from a Source (ADR-0013, ADR-0022, ADR-0023).
 *
 * Every hop, the first URL and each redirect, must pass all of:
 *   1. `checkPublicHttpsUrl`: https, a host name, no credentials or port;
 *   2. the Source's host allow-list;
 *   3. DNS: every address the host resolves to must be public, which refuses
 *      private, loopback, link-local and cloud metadata addresses.
 * Redirects are followed by hand so each one is checked, up to a limit. One
 * timeout covers the whole request, redirects and body included, and the body
 * is read as a stream and cut off at a size limit. With `streamBody`, a 2xx
 * body is handed to the caller chunk by chunk instead of being buffered, with
 * the same size limit, so a very large response (Wordfence) never sits in
 * memory whole. Its timeout then counts only time spent waiting on the
 * network, not time the caller spends between chunks (storing records).
 *
 * Runtime-neutral: `fetch` and DNS resolution are passed in, so tests use fakes
 * and the Bun-specific resolver lives in `@sti/sync`.
 *
 * Known limit: `fetch` resolves the host again itself, so a host whose DNS
 * changes between our check and the connection (DNS rebinding) could still
 * reach a private address. The host allow-list is what closes that gap: only
 * hosts we chose, run by the Source's own operator, are ever fetched.
 */

export type FetchFunction = (url: string, init: RequestInit) => Promise<Response>;

/** Every address a host name resolves to, IPv4 and IPv6. */
export type ResolveHostAddresses = (hostname: string) => Promise<readonly string[]>;

export interface SsrfGuardOptions {
  readonly fetch: FetchFunction;
  readonly resolveHostAddresses: ResolveHostAddresses;
  /** Lower-case host names this request may reach, redirects included. */
  readonly allowedHosts: readonly string[];
  readonly userAgent: string;
  readonly timeoutMs: number;
  readonly maxBodyBytes: number;
  readonly maxRedirects: number;
}

export interface GuardedRequest {
  readonly method?: "GET" | "POST";
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  /** Header names dropped if a redirect moves to another host, such as the API key. */
  readonly sensitiveHeaders?: readonly string[];
  /**
   * Hand a 2xx body over as `stream` instead of buffering it. Other statuses
   * are still buffered: they are small, and nobody reads them as a stream.
   */
  readonly streamBody?: boolean;
}

/**
 * A response body read as it arrives. The size limit and the request timeout
 * still apply while it is read. Read it once, to the end, or `cancel()` it:
 * the timeout counts time spent waiting for chunks, from the request's start,
 * and not time the caller spends between them.
 */
export interface GuardedBodyStream {
  chunks(): AsyncIterable<Uint8Array>;
  cancel(): Promise<void>;
}

export interface GuardedResponse {
  readonly status: number;
  /** The final URL, after redirects. */
  readonly url: string;
  readonly headers: Headers;
  /** The whole body; empty when it comes as `stream` instead. */
  readonly body: Uint8Array;
  /** Set only for a 2xx answer to a `streamBody` request. */
  readonly stream?: GuardedBodyStream;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Headers the caller may not set: they would defeat the checks above. */
const FORBIDDEN_HEADERS = new Set(["host", "user-agent", "content-length"]);

function normaliseHost(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "");
}

async function checkHop(url: string, options: SsrfGuardOptions): Promise<URL> {
  const check = checkPublicHttpsUrl(url);
  if (!check.ok) {
    throw new SourceFetchError(
      "blocked-url",
      `Refused ${describeUrlForErrors(url)}: ${check.reason}`,
    );
  }
  const host = normaliseHost(check.url.hostname);
  if (!options.allowedHosts.includes(host)) {
    throw new SourceFetchError(
      "host-not-allowed",
      `Refused ${describeUrlForErrors(check.url)}: ${host} is not on this Source's host allow-list`,
    );
  }
  let addresses: readonly string[];
  try {
    addresses = await options.resolveHostAddresses(host);
  } catch (cause) {
    throw new SourceFetchError("dns", `Could not resolve ${host}`, { cause });
  }
  if (addresses.length === 0) throw new SourceFetchError("dns", `Could not resolve ${host}`);
  if (!addresses.every(isPublicIpAddress)) {
    throw new SourceFetchError(
      "blocked-address",
      `Refused ${describeUrlForErrors(check.url)}: ${host} resolves to a private or local address`,
    );
  }
  return check.url;
}

function tooLargeError(url: URL, maxBytes: number): SourceFetchError {
  return new SourceFetchError(
    "too-large",
    `Response from ${describeUrlForErrors(url)} is larger than ${maxBytes} bytes`,
  );
}

/** Refuses a body whose declared length is already over the limit, before reading it. */
async function refuseDeclaredTooLarge(response: Response, url: URL, maxBytes: number) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw tooLargeError(url, maxBytes);
  }
}

/** Called around each wait for a chunk, so a stream can time only the network. */
interface ReadTimer {
  beforeRead(): void;
  afterRead(): void;
}

/**
 * Yields a body's chunks, failing as soon as they pass `maxBytes` in all. The
 * reader is cancelled when the signal aborts, when the limit is passed, and
 * when the caller stops early.
 */
async function* readBodyChunks(
  body: ReadableStream<Uint8Array>,
  url: URL,
  maxBytes: number,
  signal: AbortSignal,
  readTimer?: ReadTimer,
): AsyncGenerator<Uint8Array, void, void> {
  const reader = body.getReader();
  let finished = false;
  const stop = () => {
    reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  let total = 0;
  try {
    for (;;) {
      let chunk: Awaited<ReturnType<typeof reader.read>>;
      try {
        readTimer?.beforeRead();
        chunk = await reader.read();
      } catch (cause) {
        if (signal.aborted) throw signal.reason;
        // The connection dropped after the headers: retryable, like any network fault.
        throw new SourceFetchError(
          "network",
          `The connection to ${describeUrlForErrors(url)} dropped while reading the response`,
          { cause },
        );
      } finally {
        readTimer?.afterRead();
      }
      const { done, value } = chunk;
      if (signal.aborted) throw signal.reason;
      if (done) {
        finished = true;
        return;
      }
      total += value.byteLength;
      if (total > maxBytes) throw tooLargeError(url, maxBytes);
      yield value;
    }
  } finally {
    signal.removeEventListener("abort", stop);
    if (!finished) stop();
  }
}

/** Reads a whole body into memory, stopping as soon as it passes `maxBytes`. */
async function readBodyWithLimit(
  response: Response,
  url: URL,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Uint8Array> {
  await refuseDeclaredTooLarge(response, url, maxBytes);
  if (response.body === null) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of readBodyChunks(response.body, url, maxBytes, signal)) {
    chunks.push(chunk);
    total += chunk.byteLength;
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

class GuardTimeout extends Error {}

/** Settles with `promise`, or rejects as soon as `signal` aborts, whichever is first. */
function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

export async function fetchWithSsrfGuard(
  url: string,
  request: GuardedRequest,
  options: SsrfGuardOptions,
): Promise<GuardedResponse> {
  const controller = new AbortController();
  const startedAt = Date.now();
  const timer = setTimeout(() => controller.abort(new GuardTimeout()), options.timeoutMs);
  // Once a body is handed over as a stream, the stream clears the timer.
  let timerHandedOver = false;
  const firstHost = (() => {
    try {
      return normaliseHost(new URL(url).hostname);
    } catch {
      return "";
    }
  })();

  let method = request.method ?? "GET";
  let body = request.body;
  let current = url;
  const sensitive = new Set((request.sensitiveHeaders ?? []).map((h) => h.toLowerCase()));

  try {
    for (let hop = 0; ; hop += 1) {
      // DNS can hang too, so it counts against the timeout.
      const target = await raceAbort(checkHop(current, options), controller.signal);
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers ?? {})) {
        const lower = name.toLowerCase();
        if (FORBIDDEN_HEADERS.has(lower)) continue;
        if (sensitive.has(lower) && normaliseHost(target.hostname) !== firstHost) continue;
        headers.set(name, value);
      }
      headers.set("user-agent", options.userAgent);

      let response: Response;
      try {
        response = await raceAbort(
          options.fetch(target.href, {
            method,
            headers,
            redirect: "manual",
            signal: controller.signal,
            ...(body === undefined ? {} : { body }),
          }),
          controller.signal,
        );
      } catch (cause) {
        if (controller.signal.aborted) throw controller.signal.reason;
        throw new SourceFetchError("network", `Could not reach ${describeUrlForErrors(target)}`, {
          cause,
        });
      }

      const location = response.headers.get("location");
      if (REDIRECT_STATUSES.has(response.status) && location !== null) {
        await response.body?.cancel().catch(() => {});
        if (hop >= options.maxRedirects) {
          throw new SourceFetchError(
            "too-many-redirects",
            `More than ${options.maxRedirects} redirects from ${describeUrlForErrors(url)}`,
          );
        }
        // Like fetch itself: 303, and 301/302 after a POST, continue as GET.
        if (response.status === 303 || (method === "POST" && response.status <= 302)) {
          method = "GET";
          body = undefined;
        }
        current = new URL(location, target).href;
        continue;
      }

      if (
        request.streamBody === true &&
        response.status >= 200 &&
        response.status < 300 &&
        response.body !== null
      ) {
        await refuseDeclaredTooLarge(response, target, options.maxBodyBytes);
        // From here the stream times only its waits on the network.
        timerHandedOver = true;
        clearTimeout(timer);
        return {
          status: response.status,
          url: target.href,
          headers: response.headers,
          body: new Uint8Array(),
          stream: streamOf(
            response.body,
            target,
            options,
            controller,
            options.timeoutMs - (Date.now() - startedAt),
          ),
        };
      }

      const bytes = await readBodyWithLimit(
        response,
        target,
        options.maxBodyBytes,
        controller.signal,
      );
      return { status: response.status, url: target.href, headers: response.headers, body: bytes };
    }
  } catch (error) {
    throw asTimeoutError(error, current, options.timeoutMs);
  } finally {
    if (!timerHandedOver) clearTimeout(timer);
  }
}

function asTimeoutError(error: unknown, url: string | URL, timeoutMs: number): unknown {
  if (!(error instanceof GuardTimeout)) return error;
  return new SourceFetchError(
    "timeout",
    `No complete response from ${describeUrlForErrors(url)} within ${timeoutMs} ms`,
  );
}

/**
 * The body as a stream that keeps the size limit and the request's timeout.
 * The timeout is a budget of network time: what is left of it when the
 * headers arrive is spent only while waiting for a chunk, so the caller may
 * take as long as it needs with each one (the runner stores records then).
 */
function streamOf(
  body: ReadableStream<Uint8Array>,
  url: URL,
  options: SsrfGuardOptions,
  controller: AbortController,
  budgetMs: number,
): GuardedBodyStream {
  let used = false;
  let remaining = budgetMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitStartedAt = 0;
  const readTimer: ReadTimer = {
    beforeRead() {
      waitStartedAt = Date.now();
      timer = setTimeout(() => controller.abort(new GuardTimeout()), Math.max(remaining, 0));
    },
    afterRead() {
      clearTimeout(timer);
      timer = undefined;
      remaining -= Date.now() - waitStartedAt;
    },
  };
  return {
    async *chunks() {
      if (used) throw new Error("A streamed response body can be read only once");
      used = true;
      try {
        yield* readBodyChunks(body, url, options.maxBodyBytes, controller.signal, readTimer);
      } catch (error) {
        throw asTimeoutError(error, url, options.timeoutMs);
      } finally {
        clearTimeout(timer);
      }
    },
    async cancel() {
      clearTimeout(timer);
      if (!used) {
        used = true;
        await body.cancel().catch(() => {});
      }
    },
  };
}
