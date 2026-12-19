import { z } from "zod";
import type { Secret } from "../config/secret.ts";
import { InvalidSourceRecordError } from "./check-source-record-draft.ts";
import { SourceDefinitionError } from "./source.ts";
import { SourceFetchError } from "./source-fetch-error.ts";

/**
 * Turns a failed Sync's error into the short text stored as the Source's last
 * error and shown on its health (ADR-0022). Only messages this project wrote
 * are kept; anything else (a driver error, a parser's message quoting the
 * response) becomes its error name, so upstream text and internals never leak.
 * Any key value is redacted as a last line of defence.
 */
export const MAX_SYNC_ERROR_LENGTH = 300;

export function summarizeSyncError(error: unknown, secrets: readonly (Secret | null)[]): string {
  let text: string;
  if (
    error instanceof SourceFetchError ||
    error instanceof InvalidSourceRecordError ||
    error instanceof SourceDefinitionError
  ) {
    text = error.message;
  } else if (error instanceof z.ZodError) {
    text = "The response did not have the shape this Source expects";
  } else if (error instanceof Error) {
    text = `Unexpected error (${error.name})`;
  } else {
    text = "Unexpected error";
  }
  for (const secret of secrets) {
    const value = secret?.reveal();
    if (value !== undefined && value !== "") text = text.replaceAll(value, "[redacted]");
  }
  return text.length > MAX_SYNC_ERROR_LENGTH
    ? `${text.slice(0, MAX_SYNC_ERROR_LENGTH - 1)}…`
    : text;
}
