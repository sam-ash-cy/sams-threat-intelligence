import {
  ADMIN_CSRF_HEADER,
  type AdminSessionResponse,
  adminSessionResponseSchema,
} from "@sti/core";
import { ApiRequestError } from "./read-api.ts";

/**
 * Calls to `/api/admin/*`. The session cookie is httpOnly, so the
 * page never sees it; the CSRF token goes in a header on every write.
 */

/** Sends one Admin request; throws `ApiRequestError` on a non-2xx answer. */
export async function sendAdminRequest(
  path: string,
  { method = "GET", csrfToken, body }: { method?: string; csrfToken?: string; body?: unknown } = {},
): Promise<Response> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (csrfToken !== undefined) headers[ADMIN_CSRF_HEADER] = csrfToken;
  // A file goes as it is; anything else as JSON.
  const file = body instanceof Blob;
  if (body !== undefined) {
    headers["content-type"] = file ? "application/octet-stream" : "application/json";
  }
  const response = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    ...(body === undefined ? {} : { body: file ? body : JSON.stringify(body) }),
  });
  if (!response.ok) {
    const wait = Number(response.headers.get("retry-after"));
    const error = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
    throw new ApiRequestError(
      response.status,
      typeof error?.error?.code === "string" ? error.error.code : null,
      Number.isInteger(wait) && wait > 0 ? wait : null,
    );
  }
  return response;
}

/** The signed-in session, or null when the Admin is not signed in. */
export async function readAdminSession(): Promise<AdminSessionResponse | null> {
  try {
    const response = await sendAdminRequest("/api/admin/session");
    return adminSessionResponseSchema.parse(await response.json());
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) return null;
    throw error;
  }
}

export async function signInAsAdmin(password: string): Promise<AdminSessionResponse> {
  const response = await sendAdminRequest("/api/admin/login", {
    method: "POST",
    body: { password },
  });
  return adminSessionResponseSchema.parse(await response.json());
}

export async function signOutAdmin(csrfToken: string): Promise<void> {
  await sendAdminRequest("/api/admin/logout", { method: "POST", csrfToken });
}
