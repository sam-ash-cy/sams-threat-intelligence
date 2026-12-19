import { SOURCE_SKIP_KINDS, type SourceSkip } from "../domain/source.ts";

/**
 * Checks a skip a Source recorded before the runner stores it (ADR-0022): a
 * known kind, and a key and reason that are short, plain text. Keys are IDs
 * and days, reasons a few words, so anything longer is not what an adapter
 * should send, and is refused rather than truncated.
 */

export const MAX_SKIP_KEY_LENGTH = 200;
export const MAX_SKIP_REASON_LENGTH = 100;

const PLAIN_TEXT = /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/;

export function isValidSourceSkip(skip: SourceSkip): boolean {
  return (
    SOURCE_SKIP_KINDS.includes(skip.kind) &&
    typeof skip.key === "string" &&
    skip.key.length <= MAX_SKIP_KEY_LENGTH &&
    PLAIN_TEXT.test(skip.key) &&
    typeof skip.reason === "string" &&
    skip.reason.length <= MAX_SKIP_REASON_LENGTH &&
    PLAIN_TEXT.test(skip.reason)
  );
}
