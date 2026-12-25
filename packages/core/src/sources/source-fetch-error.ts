/**
 * Why a Source request failed. The message names the host and path only, never
 * the query string, headers or body, so it is safe to store as a Source's last
 * error and to log.
 */
export type SourceFetchFailure =
  | "blocked-url" // failed the static check: not https, IP literal, internal name...
  | "host-not-allowed" // not on the Source's host allow-list
  | "blocked-address" // the host resolved to a private, loopback or metadata address
  | "dns" // the host did not resolve
  | "too-many-redirects"
  | "timeout"
  | "too-large" // the response was bigger than the size limit
  | "network" // the connection failed
  | "http-status" // a status the caller does not accept
  | "rate-limited" // 429 or 503 that retrying did not get past
  | "invalid-response"; // the body was not what the Source expected

const RETRYABLE: ReadonlySet<SourceFetchFailure> = new Set(["timeout", "network", "dns"]);

export class SourceFetchError extends Error {
  readonly failure: SourceFetchFailure;
  readonly status: number | undefined;
  /** How long the upstream asked us to wait, from Retry-After. */
  readonly retryAfterMs: number | undefined;

  constructor(
    failure: SourceFetchFailure,
    message: string,
    options: { status?: number; retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "SourceFetchError";
    this.failure = failure;
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
  }

  /** Worth another try: a transient network fault, timeout, 429 or 5xx gateway error. */
  get retryable(): boolean {
    if (RETRYABLE.has(this.failure) || this.failure === "rate-limited") return true;
    return this.failure === "http-status" && [502, 503, 504].includes(this.status ?? 0);
  }
}

/** "host/path" of a URL, without query or fragment, for error messages. */
export function describeUrlForErrors(url: URL | string): string {
  try {
    const parsed = typeof url === "string" ? new URL(url) : url;
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return "an invalid URL";
  }
}

/** An "invalid-response" error that names the URL and what was wrong with its body. */
export function invalidResponseError(url: string, problem: string): SourceFetchError {
  return new SourceFetchError("invalid-response", `${describeUrlForErrors(url)} ${problem}`);
}
