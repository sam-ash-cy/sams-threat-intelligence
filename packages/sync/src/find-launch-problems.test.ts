import { expect, test } from "bun:test";
import { loadEnv } from "@sti/core";
import { findLaunchProblems, restoreTestReminder } from "./find-launch-problems.ts";
import { registeredSources } from "./registered-sources.ts";

const launchEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://sti:secret@db.example:5432/sti",
  SITE_URL: "https://example.org",
  SITE_INDEXING: "on",
  ADMIN_PASSWORD_HASH: "$argon2id$v=19$m=65536,t=2,p=1$abc$def",
};

test("launch settings with only reviewed Sources have no problems", () => {
  expect(findLaunchProblems(loadEnv(launchEnv), [], "example.org")).toEqual([]);
});

test("a privacy contact domain that is not the site's own blocks the launch", () => {
  const problem =
    "SITE_DOMAIN: set it to the site's domain in packages/core/src/site/site-contact.ts, or set PRIVACY_CONTACT_EMAIL";
  expect(findLaunchProblems(loadEnv(launchEnv), [])).toEqual([problem]);
  expect(findLaunchProblems(loadEnv(launchEnv), [], "ample.org")).toEqual([problem]);
  expect(findLaunchProblems(loadEnv(launchEnv), [], "www.example.org")).toEqual([problem]);
  const onWww = loadEnv({ ...launchEnv, SITE_URL: "https://www.example.org" });
  expect(findLaunchProblems(onWww, [], "example.org")).toEqual([]);
});

test("PRIVACY_CONTACT_EMAIL replaces SITE_DOMAIN, and must be on the site's domain", () => {
  const withContact = (email: string) => loadEnv({ ...launchEnv, PRIVACY_CONTACT_EMAIL: email });
  expect(findLaunchProblems(withContact("privacy@example.org"), [])).toEqual([]);
  expect(findLaunchProblems(withContact("someone@mail.example"), [], "example.org")).toEqual([
    "PRIVACY_CONTACT_EMAIL: use an address on the site's domain",
  ]);
  expect(() => loadEnv({ PRIVACY_CONTACT_EMAIL: "not an email" })).toThrow(
    "PRIVACY_CONTACT_EMAIL: must be an email address",
  );
});

test("the default settings name every setting the launch needs, never a value", () => {
  const problems = findLaunchProblems(loadEnv({}), []);
  expect(problems.map((p) => p.split(":")[0])).toEqual([
    "NODE_ENV",
    "DATABASE_URL",
    "SITE_URL",
    "SITE_DOMAIN",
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
  expect(findLaunchProblems(env, [], "example.org")).toEqual([
    "SITE_URL: set it to the site's public https address",
    "ADMIN_COOKIE_SECURE: keep it true over https",
  ]);
});

test("Sources needing review block the launch, unless a missing key keeps them from running", () => {
  const problems = (extra: Record<string, string>) =>
    findLaunchProblems(loadEnv({ ...launchEnv, ...extra }), registeredSources());
  expect(problems({})).not.toContain("Source wordfence: terms need review");
  expect(problems({})).toContain("Source msrc: terms need review");
  expect(problems({ WORDFENCE_API_KEY: "k" })).toContain("Source wordfence: terms need review");
});

test("a reviewed Source whose terms do not allow commercial use blocks the launch", () => {
  const msrc = registeredSources().find((s) => s.id === "msrc");
  if (msrc === undefined) throw new Error("msrc is registered");
  const reviewed = (commercial: "permission-required" | "unknown" | "allowed") => ({
    ...msrc,
    terms: { ...msrc.terms, review: "reviewed" as const, commercial },
  });
  const blocked = "Source msrc: terms do not allow commercial use";
  expect(
    findLaunchProblems(loadEnv(launchEnv), [reviewed("permission-required")], "example.org"),
  ).toEqual([blocked]);
  expect(findLaunchProblems(loadEnv(launchEnv), [reviewed("unknown")], "example.org")).toEqual([
    blocked,
  ]);
  expect(findLaunchProblems(loadEnv(launchEnv), [reviewed("allowed")], "example.org")).toEqual([]);
});

test("reminds when no restore test passed in the last 90 days", () => {
  const now = new Date("2026-12-24T00:00:00Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  expect(restoreTestReminder(null, now)).toContain("No restore test recorded");
  expect(restoreTestReminder(daysAgo(90), now)).toBeUndefined();
  expect(restoreTestReminder(daysAgo(91), now)).toContain("91 days ago");
});
