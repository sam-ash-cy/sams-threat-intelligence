import { z } from "zod";
import { adminLogRangeSchema } from "./admin-review-api.ts";
import { isoDateTime, pageLimitSchema, pageOffsetSchema } from "./api-fields.ts";

/** What one row of the Admin sign-in log records. */
export const ADMIN_SIGN_IN_EVENTS = [
  "login-success",
  "login-failure",
  "login-blocked",
  "logout",
  "session-ended",
] as const;
export type AdminSignInEvent = (typeof ADMIN_SIGN_IN_EVENTS)[number];

/** `GET /api/admin/sign-ins` query: one page, by event, IP text, country and date range. */
export const adminSignInQuerySchema = adminLogRangeSchema.extend({
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
  event: z.enum(ADMIN_SIGN_IN_EVENTS).optional(),
  ip: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[0-9a-fA-F.:]+$/)
    .optional(),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .optional(),
});
export type AdminSignInQuery = z.output<typeof adminSignInQuerySchema>;

/** `GET /api/admin/sign-ins`: one page of the sign-in log, newest first. */
export const adminSignInListSchema = z.strictObject({
  total: z.number().int().min(0),
  items: z.array(
    z.strictObject({
      id: z.number().int(),
      at: isoDateTime,
      event: z.enum(ADMIN_SIGN_IN_EVENTS),
      ip: z.string().nullable(),
      userAgent: z.string().nullable(),
      acceptLanguage: z.string().nullable(),
      country: z.string().nullable(),
      cfRay: z.string().nullable(),
      method: z.string().nullable(),
      path: z.string().nullable(),
      sessionRef: z.string().nullable(),
      failureCount: z.number().int().nullable(),
      /** A successful sign-in from an IP that did not sign in in the 30 days before. */
      newIp: z.boolean(),
    }),
  ),
});
export type AdminSignInList = z.output<typeof adminSignInListSchema>;

/** `GET /api/admin/sign-ins/summary`: the sign-in before this session's, and failures since. */
export const adminSignInSummarySchema = z.strictObject({
  last: z
    .strictObject({ at: isoDateTime, ip: z.string().nullable(), country: z.string().nullable() })
    .nullable(),
  failedSince: z.number().int().min(0),
});
export type AdminSignInSummary = z.output<typeof adminSignInSummarySchema>;
