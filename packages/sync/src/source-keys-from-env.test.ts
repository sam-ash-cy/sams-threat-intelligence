import { expect, test } from "bun:test";
import { loadEnv } from "@sti/core";
import { sourceKeysFromEnv } from "./source-keys-from-env.ts";

test("maps each configured key to its Source, and runs with none (ADR-0010)", () => {
  expect(sourceKeysFromEnv(loadEnv({})).size).toBe(0);
  const keys = sourceKeysFromEnv(loadEnv({ NVD_API_KEY: "n", WORDFENCE_API_KEY: "w" }));
  expect([...keys.keys()]).toEqual(["nvd", "wordfence"]);
  expect(keys.get("nvd")?.reveal()).toBe("n");
  expect(String(keys.get("wordfence"))).toBe("[redacted]");
});
