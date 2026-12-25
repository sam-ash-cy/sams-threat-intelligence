import { z } from "zod";

/**
 * The one error shape every `/api` route answers with. The
 * message is our own fixed text; it never repeats what the request sent.
 * `fields` names the query or path fields that failed validation.
 */
export const API_ERROR_CODES = [
  "invalid-request",
  "not-found",
  "rate-limited",
  "internal-error",
  "unauthorized",
  "forbidden",
  "locked",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(API_ERROR_CODES),
    message: z.string(),
    fields: z.array(z.string()).optional(),
  }),
});
export type ApiError = z.output<typeof apiErrorSchema>;
