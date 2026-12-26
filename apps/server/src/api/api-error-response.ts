import type { ApiErrorCode } from "@sti/core";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** A query or path value that failed its schema; answered as a 400 by `apiErrorResponse`. */
export class InvalidRequestError extends Error {
  constructor(readonly fields: string[]) {
    super("Invalid request");
    this.name = "InvalidRequestError";
  }
}

/** The one error body every API route uses. Messages are fixed text, never the request's input. */
export function apiErrorResponse(
  c: Context,
  status: ContentfulStatusCode,
  code: ApiErrorCode,
  fields?: string[],
) {
  const message = {
    "invalid-request": "The request is not valid.",
    "not-found": "Not found.",
    "rate-limited": "Too many requests. Try again later.",
    "internal-error": "Internal server error.",
    unauthorized: "Sign in as the Admin first.",
    forbidden: "This request was refused.",
    locked: "An env variable sets this, so it cannot be changed here.",
  }[code];
  c.header("Cache-Control", "no-store");
  return c.json({ error: { code, message, ...(fields === undefined ? {} : { fields }) } }, status);
}
