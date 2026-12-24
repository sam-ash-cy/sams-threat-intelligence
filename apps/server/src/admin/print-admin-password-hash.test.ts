import { expect, test } from "bun:test";
import { loadEnv } from "@sti/core";
import { envLineForPasswordHash } from "./print-admin-password-hash.ts";

test("the printed .env line reads back as the same hash once Bun unescapes it", async () => {
  const hash = await Bun.password.hash("a long enough password", "argon2id");
  const line = envLineForPasswordHash(hash);
  expect(line).toStartWith("ADMIN_PASSWORD_HASH=\\$argon2id\\$");
  // What Bun does to the value when it reads .env: `\$` becomes `$`.
  const value = line.slice("ADMIN_PASSWORD_HASH=".length).replaceAll("\\$", "$");
  expect(loadEnv({ ADMIN_PASSWORD_HASH: value }).ADMIN_PASSWORD_HASH?.reveal()).toBe(hash);
});

test("reads the password from stdin and never prints it", async () => {
  const password = "piped-in password 123";
  const run = Bun.spawn(["bun", `${import.meta.dir}/print-admin-password-hash.ts`], {
    stdin: new Blob([`${password}\n`]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const out = await new Response(run.stdout).text();
  const err = await new Response(run.stderr).text();
  expect(await run.exited).toBe(0);
  expect(out + err).not.toContain(password);
  const hash = out.trim().slice("ADMIN_PASSWORD_HASH=".length).replaceAll("\\$", "$");
  expect(await Bun.password.verify(password, hash)).toBe(true);
});

test("refuses a short password", async () => {
  const run = Bun.spawn(["bun", `${import.meta.dir}/print-admin-password-hash.ts`], {
    stdin: new Blob(["short\n"]),
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(await run.exited).toBe(1);
  expect(await new Response(run.stdout).text()).toBe("");
});
