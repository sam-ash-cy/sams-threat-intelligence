import { z } from "zod";

/**
 * The Admin login's contract (ADR-0015, ADR-0022, ADR-0051). There is one
 * Admin, so the login takes only the password: no user name to enumerate.
 */

/** Long enough for any passphrase, short enough that hashing it stays cheap. */
export const ADMIN_PASSWORD_MAX_LENGTH = 1024;

export const adminLoginRequestSchema = z.strictObject({
  password: z.string().min(1).max(ADMIN_PASSWORD_MAX_LENGTH),
});
export type AdminLoginRequest = z.output<typeof adminLoginRequestSchema>;

/** The header every state-changing `/api/admin/*` request carries its CSRF token in. */
export const ADMIN_CSRF_HEADER = "x-csrf-token";

/** Answer to a login and to `GET /api/admin/session`: the session's CSRF token. */
export const adminSessionResponseSchema = z.strictObject({
  csrfToken: z.string().min(1),
});
export type AdminSessionResponse = z.output<typeof adminSessionResponseSchema>;
