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
 * is read as a stream and cut off at a size limit.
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
}

export interface GuardedResponse {
  readonly status: number;
  /** The final URL, after redirects. */
  readonly url: string;
  readonly headers: Headers;
  readonly body: Uint8Array;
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

/** Reads a body as a stream, stopping as soon as it passes `maxBytes`. */
async function readBodyWithLimit(
  response: Response,
  url: URL,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const tooLarge = () =>
    new SourceFetchError(
      "too-large",
      `Response from ${describeUrlForErrors(url)} is larger than ${maxBytes} bytes`,
    );
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw tooLarge();
  }
  if (response.body === null) return new Uint8Array();
  const reader = response.body.getReader();
  const stop = () => {
    reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      let chunk: Awaited<ReturnType<typeof reader.read>>;
      try {
        chunk = await reader.read();
      } catch (cause) {
        if (signal.aborted) throw signal.reason;
        // The connection dropped after the headers: retryable, like any network fault.
        throw new SourceFetchError(
          "network",
          `The connection to ${describeUrlForErrors(url)} dropped while reading the response`,
          { cause },
        );
      }
      const { done, value } = chunk;
      if (signal.aborted) throw signal.reason;
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        stop();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", stop);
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
  const timer = setTimeout(() => controller.abort(new GuardTimeout()), options.timeoutMs);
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

      const bytes = await readBodyWithLimit(
        response,
        target,
        options.maxBodyBytes,
        controller.signal,
      );
      return { status: response.status, url: target.href, headers: response.headers, body: bytes };
    }
  } catch (error) {
    if (error instanceof GuardTimeout) {
      throw new SourceFetchError(
        "timeout",
        `No complete response from ${describeUrlForErrors(current)} within ${options.timeoutMs} ms`,
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
