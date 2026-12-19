import type { SourceRecordDraft } from "../domain/source.ts";

/**
 * Checks a draft a Source yielded before the runner stores it (ADR-0013,
 * ADR-0022): it must belong to the Source being synced, have a usable
 * external ID, and carry a JSON payload of a sane size. A bad draft fails the
 * Sync instead of being half-stored.
 */

export const MAX_EXTERNAL_ID_LENGTH = 512;
export const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;

export class InvalidSourceRecordError extends Error {
  constructor(sourceId: string, problem: string) {
    super(`Source "${sourceId}" yielded a Source Record that ${problem}`);
    this.name = "InvalidSourceRecordError";
  }
}

/** Postgres JSONB refuses NUL characters and lone UTF-16 surrogates. */
function isStorableText(text: string): boolean {
  return !text.includes("\u0000") && text.isWellFormed();
}

/**
 * Returns the payload as JSON text, ready to store and hash. Error messages
 * never quote the draft (not even its external ID): they are stored as the
 * Source's last error and shown publicly (ADR-0022).
 */
export function checkSourceRecordDraft(draft: SourceRecordDraft, sourceId: string): string {
  const fail = (problem: string): never => {
    throw new InvalidSourceRecordError(sourceId, problem);
  };
  if (draft.sourceId !== sourceId) fail("claims to come from another Source");
  if (typeof draft.externalId !== "string" || draft.externalId.trim() === "") {
    fail("has no external ID");
  }
  if (draft.externalId.length > MAX_EXTERNAL_ID_LENGTH) fail("has an overlong external ID");
  if (!isStorableText(draft.externalId)) fail("has an external ID the database cannot store");
  if (draft.modifiedAt !== null && Number.isNaN(draft.modifiedAt.getTime())) {
    fail("has an invalid modified date");
  }
  let storable = true;
  let json: string | undefined;
  try {
    json = JSON.stringify(draft.payload, (key, value: unknown) => {
      if (!isStorableText(key) || (typeof value === "string" && !isStorableText(value))) {
        storable = false;
      }
      return value;
    });
  } catch {
    fail("has a payload that is not JSON");
  }
  if (json === undefined || draft.payload === null) return fail("has an empty payload");
  if (!storable) fail("has text the database cannot store (a NUL or a broken character)");
  if (new TextEncoder().encode(json).byteLength > MAX_PAYLOAD_BYTES) {
    fail(`is larger than ${MAX_PAYLOAD_BYTES} bytes`);
  }
  return json;
}

/**
 * Whether the runner would store this draft. An adapter uses it to skip a
 * record the runner would refuse every time (too large, or with a NUL),
 * since one such record would otherwise fail every Sync.
 */
export function isStorableSourceRecord(draft: SourceRecordDraft, sourceId: string): boolean {
  try {
    checkSourceRecordDraft(draft, sourceId);
    return true;
  } catch (error) {
    if (error instanceof InvalidSourceRecordError) return false;
    throw error;
  }
}
