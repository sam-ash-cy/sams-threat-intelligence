import { expect, test } from "bun:test";
import { registeredAdvisoryDraftReaders } from "./registered-advisory-draft-readers.ts";
import { registeredSources } from "./registered-sources.ts";

test("every reader belongs to a registered Source, once", () => {
  const sourceIds = new Set(registeredSources().map((s) => s.id));
  const readerIds = registeredAdvisoryDraftReaders().map((r) => r.sourceId);
  expect(new Set(readerIds).size).toBe(readerIds.length);
  for (const id of readerIds) expect(sourceIds.has(id)).toBe(true);
});

test("only the CISA KEV reader may mark Advisories Exploited", () => {
  for (const reader of registeredAdvisoryDraftReaders()) {
    if (reader.origin === "kev") expect(reader.sourceId).toBe("cisa-kev");
  }
});
