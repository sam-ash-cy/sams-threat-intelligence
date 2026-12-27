import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashMergeCode } from "./hash-merge-code.ts";

const folder = await mkdtemp(join(tmpdir(), "merge-code-"));
afterAll(() => rm(folder, { recursive: true }));

test("the hash changes with the code and the readers, not with tests or reader order", async () => {
  await Bun.write(join(folder, "merge/merge.ts"), "export const a = 1;");
  const before = await hashMergeCode(["nvd", "osv"], [[folder, "**/*.ts"]]);
  await Bun.write(join(folder, "merge/merge.test.ts"), "test");
  expect(await hashMergeCode(["osv", "nvd"], [[folder, "**/*.ts"]])).toBe(before);
  expect(await hashMergeCode(["nvd"], [[folder, "**/*.ts"]])).not.toBe(before);
  await Bun.write(join(folder, "merge/merge.ts"), "export const a = 2;");
  expect(await hashMergeCode(["nvd", "osv"], [[folder, "**/*.ts"]])).not.toBe(before);
});

test("the real code is found, and hashes the same twice", async () => {
  expect(await hashMergeCode(["nvd"])).toBe(await hashMergeCode(["nvd"]));
});
