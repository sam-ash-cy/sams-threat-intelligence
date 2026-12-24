import { expect, test } from "bun:test";
import { Secret } from "@sti/core";
import { checkAdminPassword } from "./check-admin-password.ts";

const hash = new Secret(await Bun.password.hash("correct horse", "argon2id"));

test("accepts only the Admin's password", async () => {
  expect(await checkAdminPassword("correct horse", hash)).toBe(true);
  expect(await checkAdminPassword("correct horsE", hash)).toBe(false);
});

test("refuses everything when no Admin is configured or the hash is broken", async () => {
  expect(await checkAdminPassword("correct horse", undefined)).toBe(false);
  expect(await checkAdminPassword("x", new Secret("$argon2id$broken"))).toBe(false);
});
