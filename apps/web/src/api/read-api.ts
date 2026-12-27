import { apiErrorSchema } from "@sti/core";
import type { z } from "zod";

/** A non-2xx answer from our API, with the contract's error code when it sent one. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    /** Seconds from `Retry-After`, which our API sends with a 429. */
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(`API answered ${status}`);
  }
}

/** A URL much longer than this is refused by servers and proxies on the way. */
const MAX_QUERY_CHARACTERS = 7_000;

/**
 * Asks one route of our own API. A query too long for a URL, such as a long Following
 * list, goes as a POST body; the API's list routes read it the same way.
 */
async function askApi(path: string, params?: URLSearchParams): Promise<Response> {
  const query = params?.toString() ?? "";
  const long = isLongQuery(query);
  const response = await fetch(query && !long ? `${path}?${query}` : path, {
    headers: { accept: "application/json" },
    ...(long && { method: "POST", body: new URLSearchParams(query) }),
  });
  if (response.ok) return response;
  const body = apiErrorSchema.safeParse(await response.json().catch(() => null));
  const wait = Number(response.headers.get("retry-after"));
  throw new ApiRequestError(
    response.status,
    body.success ? body.data.error.code : null,
    Number.isInteger(wait) && wait > 0 ? wait : null,
  );
}

/** True for a query that only a POST can carry, so a plain link cannot. */
export const isLongQuery = (query: string) => query.length > MAX_QUERY_CHARACTERS;

/** Reads a route that answers with text, such as a CSV export. */
export const readApiText = async (path: string, params: URLSearchParams) =>
  (await askApi(path, params)).text();

/**
 * Reads one route of our own API and checks the answer against the
 * contract's zod schema, which also turns ISO date strings into Dates. A
 * response that does not fit the contract throws, never half-renders.
 */
export async function readApi<T extends z.ZodType>(
  path: string,
  schema: T,
  params?: URLSearchParams,
): Promise<z.output<T>> {
  return schema.parse(await (await askApi(path, params)).json());
}

/**
 * True when the thing asked for does not exist: a 404, or a 400 for a slug or
 * ID that cannot exist (the API refuses it before looking it up).
 */
export function isNotFound(error: unknown): boolean {
  return (
    error instanceof ApiRequestError &&
    (error.status === 404 || (error.status === 400 && error.code === "invalid-request"))
  );
}

/** True when the API refused the request for going over the per-IP limit (a 429). */
export function isRateLimited(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 429;
}

/** The text shown when the API asks us to slow down. */
export const RATE_LIMITED_MESSAGE = "Too many requests, try again in a moment.";

/** The same, saying how long to wait when the API said. */
export function rateLimitedMessage(error: unknown): string {
  const wait = error instanceof ApiRequestError ? error.retryAfterSeconds : null;
  if (wait === null) return RATE_LIMITED_MESSAGE;
  return `Too many requests, try again in ${wait} ${wait === 1 ? "second" : "seconds"}.`;
}

/**
 * TanStack Query's retry rule: up to 3 retries, as by default, but none after
 * a 4xx. Asking again cannot fix a missing page or a bad request, and after a
 * 429 it only makes the limit last longer.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  const refused = error instanceof ApiRequestError && error.status >= 400 && error.status < 500;
  return failureCount < 3 && !refused;
}
