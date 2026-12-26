import { afterAll, beforeEach, expect, test } from "bun:test";
import { createLogger, Secret } from "@sti/core";
import { ADMIN_SIGN_IN_KEEP_DAYS, saveAdminSession } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { sql } from "drizzle-orm";
import { createApp } from "../create-app.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const PASSWORD = "correct horse battery staple";
const WRONG = "wrong-guess-7Hq2";
const passwordHash = new Secret(await Bun.password.hash(PASSWORD, "argon2id"));
const START = new Date("2026-12-24T09:00:00Z").getTime();
let time = START;
const lines: string[] = [];

beforeEach(async () => {
  await db.execute(sql`TRUNCATE admin_sessions, admin_sign_in, rate_limits RESTART IDENTITY`);
  time = START;
  lines.length = 0;
});

const appBehind = (trustedProxyIpHeader?: string) =>
  createApp(db, {
    websiteDir: "/nonexistent",
    admin: { passwordHash },
    rateLimit: { requestsPerMinute: 1000, now: () => time, trustedProxyIpHeader },
    logger: createLogger({ write: (line) => lines.push(line) }),
  });

const BROWSER = {
  "user-agent": `Firefox/${"x".repeat(600)}`,
  "accept-language": "en-GB,en;q=0.9",
  "cf-ipcountry": "gb",
  "cf-ray": "8f1a2b3c4d5e6f70-LHR",
  "x-real-ip": "203.0.113.7",
};

const login = (site: ReturnType<typeof appBehind>, password: string) =>
  site.request("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...BROWSER },
    body: JSON.stringify({ password }),
  });

type StoredRow = {
  event: string;
  failure_count: number | null;
  user_agent: string | null;
  session_ref: string | null;
  [column: string]: unknown;
};
const signInRows = async () =>
  ((await db.execute(sql`SELECT * FROM admin_sign_in ORDER BY id`)) as { rows: StoredRow[] }).rows;

async function signedIn(site: ReturnType<typeof appBehind>) {
  const res = await login(site, PASSWORD);
  const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
  const { csrfToken } = (await res.json()) as { csrfToken: string };
  return { cookie, csrfToken };
}

test("each login, block, logout and ended session leaves a row, never the password", async () => {
  const site = appBehind("x-real-ip");
  expect((await login(site, WRONG)).status).toBe(401);
  const { cookie, csrfToken } = await signedIn(site);
  const logout = await site.request("/api/admin/logout", {
    method: "POST",
    headers: { cookie, "x-csrf-token": csrfToken },
  });
  expect(logout.status).toBe(204);
  for (let i = 0; i < 5; i++) await login(site, WRONG);
  expect((await login(site, PASSWORD)).status).toBe(429);
  time += 16 * 60_000;
  const idle = await signedIn(site);
  time += 31 * 60_000;
  expect(
    (await site.request("/api/admin/session", { headers: { cookie: idle.cookie } })).status,
  ).toBe(401);

  const rows = await signInRows();
  expect(rows.map((r) => [r.event, r.failure_count])).toEqual([
    ["login-failure", 1],
    ["login-success", null],
    ["logout", null],
    ["login-failure", 1],
    ["login-failure", 2],
    ["login-failure", 3],
    ["login-failure", 4],
    ["login-failure", 5],
    ["login-blocked", 5],
    ["login-success", null],
    ["session-ended", null],
  ]);
  expect(rows[0]).toMatchObject({
    ip: "203.0.113.7",
    country: "GB",
    cf_ray: "8f1a2b3c4d5e6f70-LHR",
    accept_language: "en-GB,en;q=0.9",
    method: "POST",
    path: "/api/admin/login",
  });
  expect(String(rows[0]?.user_agent)).toHaveLength(512);
  expect(rows[1]?.session_ref).toMatch(/^[0-9a-f]{12}$/);
  expect(rows[2]?.session_ref).toBe(rows[1]?.session_ref);
  // Neither the attempted password nor the cookie nor the CSRF token, in the log or the rows.
  const stored = JSON.stringify(rows);
  const logged = lines.join("\n");
  for (const secret of [WRONG, PASSWORD, cookie.split("=")[1] ?? "", csrfToken]) {
    expect(stored).not.toContain(secret);
    expect(logged).not.toContain(secret);
  }
  expect(logged).not.toContain("203.0.113.7");
});

test("a flood of refused logins leaves one blocked row per lockout window", async () => {
  const site = appBehind();
  // Five failures, five refused by the lockout, then five by the per-minute limit.
  for (let i = 0; i < 5; i++) await login(site, WRONG);
  for (let i = 0; i < 10; i++) expect((await login(site, WRONG)).status).toBe(429);
  const blocked = (await signInRows()).filter((r) => r.event === "login-blocked");
  expect(blocked).toHaveLength(1);
});

test("without the trusted proxy, Cloudflare's headers are ignored", async () => {
  await login(appBehind(), WRONG);
  expect((await signInRows())[0]).toMatchObject({ country: null, cf_ray: null, ip: "unknown" });
});

test("the session cleanup records an ended session and drops rows past their time", async () => {
  const site = appBehind();
  await db.execute(
    sql`INSERT INTO admin_sign_in (at, event) VALUES (${new Date(START - (ADMIN_SIGN_IN_KEEP_DAYS + 1) * 86_400_000)}, 'logout')`,
  );
  await saveAdminSession(db, {
    idHash: "d".repeat(64),
    csrfToken: "t",
    now: new Date(START - 86_400_000),
  });
  await signedIn(site);
  expect((await signInRows()).map((r) => r.event)).toEqual(["session-ended", "login-success"]);
});

test("the sign-in log is Admin-only, paged and filtered; the summary counts failures", async () => {
  const site = appBehind("x-real-ip");
  for (const path of ["/sign-ins", "/sign-ins/summary"]) {
    expect((await site.request(`/api/admin${path}`)).status).toBe(401);
  }
  await signedIn(site);
  time += 60_000;
  await login(site, WRONG);
  time += 60_000;
  const { cookie } = await signedIn(site);
  const get = async (path: string) => site.request(`/api/admin${path}`, { headers: { cookie } });
  type Page = { total: number; items: { event: string; newIp: boolean }[] };
  const read = async (path: string) => (await (await get(path)).json()) as Page;

  const page = await read("/sign-ins?limit=2");
  expect(page.total).toBe(3);
  expect(page.items.map((r) => r.event)).toEqual(["login-success", "login-failure"]);
  expect(page.items[0]?.newIp).toBe(false);
  const firstEver = await read("/sign-ins?limit=1&offset=2");
  expect(firstEver.items[0]).toMatchObject({ event: "login-success", newIp: true });
  expect((await read("/sign-ins?event=login-failure")).total).toBe(1);
  expect((await read("/sign-ins?ip=203.0&country=gb")).total).toBe(3);
  expect((await read("/sign-ins?from=2026-12-25")).total).toBe(0);
  expect((await read("/sign-ins?to=2026-12-24")).total).toBe(3);
  for (const bad of ["limit=101", "event=other", "ip=1%27--", "country=GBR", "from=yesterday"]) {
    expect((await get(`/sign-ins?${bad}`)).status).toBe(400);
  }
  expect(await (await get("/sign-ins/summary")).json()).toEqual({
    last: { at: new Date(START).toISOString(), ip: "203.0.113.7", country: "GB" },
    failedSince: 1,
  });
});
