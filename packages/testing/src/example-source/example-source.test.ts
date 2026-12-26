import { expect, test } from "bun:test";
import { checkSourceDefinition, type SourceRecordDraft } from "@sti/core";
import { createFakeFetch, jsonResponse } from "../fake-source-network.ts";
import { exampleChangesUrl, exampleSource, readExampleFixture } from "./example-source.ts";

test("is a well-formed Source", () => {
  expect(() => checkSourceDefinition(exampleSource)).not.toThrow();
});

test("translates every page into drafts and returns the newest modified date as the cursor", async () => {
  const since = "2026-01-01T00:00:00Z";
  const { fetch, calls } = createFakeFetch({
    [exampleChangesUrl(since, 1)]: jsonResponse(await readExampleFixture("changes-page-1.json")),
    [exampleChangesUrl(since, 2)]: jsonResponse(await readExampleFixture("changes-page-2.json")),
  });
  const generator = exampleSource.sync({
    cursor: { since },
    readIdentifiers: async () => [],
    hasKey: false,
    now: new Date("2026-12-19T00:00:00Z"),
    request: {
      fetch: async (url) => {
        const response = await fetch(url, {});
        const text = await response.text();
        return {
          status: response.status,
          url,
          headers: response.headers,
          notModified: false,
          text: () => text,
          json: () => JSON.parse(text),
          bodyChunks: async function* () {
            yield new TextEncoder().encode(text);
          },
          discardBody: async () => {},
        };
      },
    },
  });
  const drafts: SourceRecordDraft[] = [];
  let next = await generator.next();
  while (next.done !== true) {
    drafts.push(next.value);
    next = await generator.next();
  }
  expect(drafts.map((d) => d.externalId)).toEqual([
    "EXA-2026-0001",
    "EXA-2026-0002",
    "EXA-2026-0003",
  ]);
  expect(drafts.every((d) => d.sourceId === "example")).toBeTrue();
  expect(next.value).toEqual({ since: "2026-12-05T16:45:00Z" });
  expect(calls).toHaveLength(2);
});
