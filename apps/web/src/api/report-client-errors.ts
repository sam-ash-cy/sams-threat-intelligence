import type { ClientErrorRequest } from "@sti/core";

/**
 * Sends errors from the Visitor's browser to `POST /api/client-errors`
 * (ADR-0072), where the server logs them. Only the error and the page's path:
 * never cookies, page text or the query string. At most `MAX_REPORTS` per page
 * load, each message once, and a failed send is dropped.
 */

const MAX_REPORTS = 10;
const reported = new Set<string>();

/** The request body for one error; undefined for errors worth nothing, such as another site's script. */
export function clientErrorPayload(
  kind: ClientErrorRequest["kind"],
  error: unknown,
  path: string,
): ClientErrorRequest | undefined {
  const message = (
    error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  ).slice(0, 500);
  // What the browser says for a cross-origin script's error: nothing to act on.
  if (message === "Script error." || message === "") return undefined;
  const stack = error instanceof Error ? error.stack?.slice(0, 4_000) : undefined;
  return { kind, message, ...(stack === undefined ? {} : { stack }), path: path.slice(0, 300) };
}

export function reportClientError(kind: ClientErrorRequest["kind"], error: unknown): void {
  const payload = clientErrorPayload(kind, error, window.location.pathname);
  if (payload === undefined || reported.size >= MAX_REPORTS || reported.has(payload.message)) {
    return;
  }
  reported.add(payload.message);
  void fetch("/api/client-errors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    credentials: "omit",
    keepalive: true,
  }).catch(() => {});
}

/** Reports errors no code caught: script errors and unhandled promise rejections. */
export function reportUncaughtClientErrors(): void {
  window.addEventListener("error", (event) =>
    reportClientError("error", event.error ?? event.message),
  );
  window.addEventListener("unhandledrejection", (event) =>
    reportClientError("unhandled-rejection", event.reason),
  );
}
