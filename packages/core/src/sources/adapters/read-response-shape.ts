import type { z } from "zod";
import type { SourceResponse } from "../conditional-fetch.ts";
import { describeUrlForErrors, SourceFetchError } from "../source-fetch-error.ts";

/**
 * Parses a Source's JSON response with a zod schema before an adapter uses it
 * (ADR-0022: validate at the boundary). A body of any other shape fails the
 * Sync as "invalid-response". The message names the host, path and what was
 * expected, never the body or zod's issues, which would quote upstream text.
 */
export function readResponseShape<T>(
  response: SourceResponse,
  schema: z.ZodType<T>,
  expected: string,
): T {
  const parsed = schema.safeParse(response.json());
  if (!parsed.success) {
    throw new SourceFetchError(
      "invalid-response",
      `Response from ${describeUrlForErrors(response.url)} is not ${expected}`,
    );
  }
  return parsed.data;
}

/** True for a request the Source refused for its rate limit, after the fetch layer's retries. */
export function isRateLimitError(error: unknown): error is SourceFetchError {
  return error instanceof SourceFetchError && error.failure === "rate-limited";
}
