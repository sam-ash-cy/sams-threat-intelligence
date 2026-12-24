import type { ConditionalFetch } from "../conditional-fetch.ts";
import { SourceFetchError } from "../source-fetch-error.ts";

/** Every 4xx but 429, which the fetch retries and reports as rate-limited. */
export const REFUSED_STATUSES = Array.from({ length: 100 }, (_, i) => 400 + i).filter(
  (s) => s !== 429,
);

export type ListedDocument =
  /** `bytes` is the body exactly as sent, for a signature check. */
  | { readonly kind: "json"; readonly json: unknown; readonly bytes: Uint8Array }
  | { readonly kind: "skip"; readonly reason: "not-published" | "too-large" | "invalid" };

/**
 * Fetches one document named in a provider's list (a CSAF feed, MSRC's update
 * list) as JSON. A document that is missing or refused (any 4xx but 429), over
 * the size limit, or not JSON gives a skip reason, so one bad document cannot
 * stop every later Sync. Network faults, 429 and 5xx still fail the Sync, which
 * the next Sync retries.
 */
export async function fetchListedDocument(
  request: ConditionalFetch,
  url: string,
): Promise<ListedDocument> {
  try {
    const response = await request.fetch(url, {
      headers: { accept: "application/json" },
      acceptStatuses: [200, ...REFUSED_STATUSES],
    });
    if (response.status !== 200) return { kind: "skip", reason: "not-published" };
    const json = response.json();
    return {
      kind: "json",
      json,
      bytes: response.bytes?.() ?? new TextEncoder().encode(response.text()),
    };
  } catch (error) {
    if (!(error instanceof SourceFetchError)) throw error;
    if (error.failure === "too-large") return { kind: "skip", reason: "too-large" };
    if (error.failure === "invalid-response") return { kind: "skip", reason: "invalid" };
    throw error;
  }
}
