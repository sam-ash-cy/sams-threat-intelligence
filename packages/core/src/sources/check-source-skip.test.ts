import { expect, test } from "bun:test";
import type { SourceSkip } from "../domain/source.ts";
import { isValidSourceSkip, MAX_SKIP_KEY_LENGTH } from "./check-source-skip.ts";

const skip = (overrides: Partial<SourceSkip> = {}): SourceSkip => ({
  kind: "gap",
  key: "2026-12-18",
  reason: "too-large",
  ...overrides,
});

test("accepts a gap or a skipped record with a short plain-text key and reason", () => {
  expect(isValidSourceSkip(skip())).toBe(true);
  expect(isValidSourceSkip(skip({ kind: "skipped-record", key: "CVE-2026-102575" }))).toBe(true);
});

test("refuses unknown kinds, empty or long text, and control characters", () => {
  expect(isValidSourceSkip(skip({ kind: "other" as SourceSkip["kind"] }))).toBe(false);
  expect(isValidSourceSkip(skip({ key: "" }))).toBe(false);
  expect(isValidSourceSkip(skip({ key: "x".repeat(MAX_SKIP_KEY_LENGTH + 1) }))).toBe(false);
  expect(isValidSourceSkip(skip({ reason: "line\nbreak" }))).toBe(false);
  expect(isValidSourceSkip(skip({ key: "a\u0000b" }))).toBe(false);
  expect(isValidSourceSkip(skip({ reason: " padded" }))).toBe(false);
});
