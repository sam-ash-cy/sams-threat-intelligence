import { expect, test } from "bun:test";
import { z } from "zod";
import { Secret } from "../config/secret.ts";
import { InvalidSourceRecordError } from "./check-source-record-draft.ts";
import { SourceDefinitionError } from "./source.ts";
import { SourceFetchError } from "./source-fetch-error.ts";
import { MAX_SYNC_ERROR_LENGTH, summarizeSyncError } from "./summarize-sync-error.ts";

test("keeps messages this project wrote", () => {
  expect(summarizeSyncError(new SourceFetchError("timeout", "No response from a.test/x"), [])).toBe(
    "No response from a.test/x",
  );
  expect(summarizeSyncError(new InvalidSourceRecordError("ex", "has no external ID"), [])).toBe(
    'Source "ex" yielded a Source Record that has no external ID',
  );
  expect(summarizeSyncError(new SourceDefinitionError("ex", "is odd"), [])).toBe(
    'Source "ex" is odd',
  );
});

test("hides other messages, which may quote upstream data or internals", () => {
  const zod = z.object({ id: z.string() }).safeParse({ id: 5 });
  expect(summarizeSyncError(zod.error, [])).toBe(
    "The response did not have the shape this Source expects",
  );
  expect(summarizeSyncError(new TypeError("password=hunter2 at db"), [])).toBe(
    "Unexpected error (TypeError)",
  );
  expect(summarizeSyncError("a string", [])).toBe("Unexpected error");
});

test("redacts key values and trims long text", () => {
  const key = new Secret("k-123");
  const error = new SourceFetchError("network", `Could not reach k-123.test/${"x".repeat(400)}`);
  const text = summarizeSyncError(error, [null, key, new Secret("")]);
  expect(text).not.toContain("k-123");
  expect(text).toStartWith("Could not reach [redacted].test/");
  expect(text.length).toBe(MAX_SYNC_ERROR_LENGTH);
});
