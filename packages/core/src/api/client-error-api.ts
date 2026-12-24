import { z } from "zod";

/**
 * `POST /api/client-errors` (ADR-0072): an error the website hit in a
 * Visitor's browser, logged on the server and sent on to error reporting.
 * Only what helps fix the bug: never cookies, page text or the query string.
 */
export const CLIENT_ERROR_KINDS = ["error", "unhandled-rejection", "render"] as const;

export const clientErrorRequestSchema = z.strictObject({
  kind: z.enum(CLIENT_ERROR_KINDS),
  message: z.string().max(500),
  stack: z.string().max(4_000).optional(),
  /** The page's path only, such as `/products/nginx`. */
  path: z.string().max(300).regex(/^\//, "must be a path"),
});

export type ClientErrorRequest = z.infer<typeof clientErrorRequestSchema>;
