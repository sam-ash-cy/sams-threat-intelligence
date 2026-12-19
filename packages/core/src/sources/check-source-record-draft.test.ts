import { expect, test } from "bun:test";
import type { SourceRecordDraft } from "../domain/source.ts";
import {
  checkSourceRecordDraft,
  InvalidSourceRecordError,
  isStorableSourceRecord,
  MAX_EXTERNAL_ID_LENGTH,
  MAX_PAYLOAD_BYTES,
} from "./check-source-record-draft.ts";

const draft = (overrides: Partial<SourceRecordDraft> = {}): SourceRecordDraft => ({
  sourceId: "example",
  externalId: "EX-1",
  payload: { id: "EX-1" },
  modifiedAt: new Date("2026-12-01T00:00:00Z"),
  ...overrides,
});

test("returns the payload as JSON text", () => {
  expect(checkSourceRecordDraft(draft(), "example")).toBe('{"id":"EX-1"}');
  expect(checkSourceRecordDraft(draft({ modifiedAt: null }), "example")).toBe('{"id":"EX-1"}');
});

test.each([
  ["another Source's record", { sourceId: "osv" }, /claims to come from another Source/],
  ["no external ID", { externalId: "  " }, /no external ID/],
  ["an overlong ID", { externalId: "x".repeat(MAX_EXTERNAL_ID_LENGTH + 1) }, /overlong/],
  ["an invalid date", { modifiedAt: new Date("nope") }, /invalid modified date/],
  ["a null payload", { payload: null }, /empty payload/],
  ["an undefined payload", { payload: undefined }, /empty payload/],
  ["a NUL character", { payload: { text: "a\u0000b" } }, /NUL/],
  ["a NUL in a key", { payload: { "a\u0000": 1 } }, /NUL/],
  ["a lone surrogate", { payload: { text: "broken \ud83d emoji" } }, /broken character/],
  ["a lone surrogate in the ID", { externalId: "x\ud800" }, /cannot store/],
  ["an oversized payload", { payload: "x".repeat(MAX_PAYLOAD_BYTES) }, /larger than/],
] as const)("refuses %s", (_, overrides, message) => {
  expect(() => checkSourceRecordDraft(draft(overrides), "example")).toThrow(message);
  expect(() => checkSourceRecordDraft(draft(overrides), "example")).toThrow(
    InvalidSourceRecordError,
  );
});

test("accepts text that only describes a NUL, and never quotes the draft in errors", () => {
  expect(
    checkSourceRecordDraft(
      draft({ payload: { text: "parser mishandles \\u0000 in paths" } }),
      "example",
    ),
  ).toContain("\\\\u0000");
  expect(() =>
    checkSourceRecordDraft(
      draft({ externalId: "<img src=x>", modifiedAt: new Date("x") }),
      "example",
    ),
  ).toThrow(/^(?!.*<img).*invalid modified date/);
});

test("refuses a payload that cannot be JSON", () => {
  const cyclic: Record<string, unknown> = {};
  cyclic["self"] = cyclic;
  expect(() => checkSourceRecordDraft(draft({ payload: cyclic }), "example")).toThrow(/not JSON/);
  expect(() => checkSourceRecordDraft(draft({ payload: 10n }), "example")).toThrow(/not JSON/);
});

test("isStorableSourceRecord says whether the runner would store a draft", () => {
  expect(isStorableSourceRecord(draft(), "example")).toBe(true);
  expect(isStorableSourceRecord(draft({ payload: { text: "a\u0000b" } }), "example")).toBe(false);
  expect(
    isStorableSourceRecord(draft({ payload: { text: "x".repeat(MAX_PAYLOAD_BYTES) } }), "example"),
  ).toBe(false);
});
