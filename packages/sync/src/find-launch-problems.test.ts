import { expect, test } from "bun:test";
import { loadEnv } from "@sti/core";
import { findLaunchProblems } from "./find-launch-problems.ts";
import { registeredSources } from "./registered-sources.ts";

const launchEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://sti:secret@db.example:5432/sti",
  SITE_URL: "https://example.org",
  SITE_INDEXING: "on",
  ADMIN_PASSWORD_HASH: "$argon2id$v=19$m=65536,t=2,p=1$abc$def",
};

test("launch settings with only reviewed Sources have no problems", () => {
  expect(findLaunchProblems(loadEnv(launchEnv), [])).toEqual([]);
});

test("the default settings name every setting the launch needs, never a value", () => {
  const problems = findLaunchProblems(loadEnv({}), []);
  expect(problems.map((p) => p.split(":")[0])).toEqual([
    "NODE_ENV",
    "DATABASE_URL",
    "SITE_URL",
    "SITE_INDEXING",
    "ADMIN_PASSWORD_HASH",
  ]);
});

test("a plain http address and an insecure cookie block the launch", () => {
  const env = loadEnv({
    ...launchEnv,
    SITE_URL: "http://example.org",
    ADMIN_COOKIE_SECURE: "false",
  });
  expect(findLaunchProblems(env, [])).toEqual([
    "SITE_URL: set it to the site's public https address",
    "ADMIN_COOKIE_SECURE: keep it true over https",
  ]);
});

test("Sources needing review block the launch, unless a missing key keeps them from running", () => {
  const problems = (extra: Record<string, string>) =>
    findLaunchProblems(loadEnv({ ...launchEnv, ...extra }), registeredSources());
  expect(problems({})).not.toContain("Source wordfence: terms need review (ADR-0043)");
  expect(problems({})).toContain("Source msrc: terms need review (ADR-0043)");
  expect(problems({ WORDFENCE_API_KEY: "k" })).toContain(
    "Source wordfence: terms need review (ADR-0043)",
  );
});

test("a reviewed Source whose terms do not allow commercial use blocks the launch", () => {
  const msrc = registeredSources().find((s) => s.id === "msrc");
  if (msrc === undefined) throw new Error("msrc is registered");
  const reviewed = (commercial: "permission-required" | "unknown" | "allowed") => ({
    ...msrc,
    terms: { ...msrc.terms, review: "reviewed" as const, commercial },
  });
  const blocked = "Source msrc: terms do not allow commercial use (ADR-0043)";
  expect(findLaunchProblems(loadEnv(launchEnv), [reviewed("permission-required")])).toEqual([
    blocked,
  ]);
  expect(findLaunchProblems(loadEnv(launchEnv), [reviewed("unknown")])).toEqual([blocked]);
  expect(findLaunchProblems(loadEnv(launchEnv), [reviewed("allowed")])).toEqual([]);
});
