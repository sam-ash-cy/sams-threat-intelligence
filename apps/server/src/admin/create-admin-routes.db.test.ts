import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { Secret } from "@sti/core";
import { createTestDb } from "@sti/db/testing";
import { sql } from "drizzle-orm";
import { createApp } from "../create-app.ts";

const handle = await createTestDb();
afterAll(() => handle.close());
beforeEach(() => handle.db.execute(sql`TRUNCATE admin_sessions, rate_limits`));

const PASSWORD = "correct horse battery staple";
const passwordHash = new Secret(await Bun.password.hash(PASSWORD, "argon2id"));
const appWith = (admin = {}) =>
  createApp(handle.db, { websiteDir: "/nonexistent", admin: { passwordHash, ...admin } });

const login = (app: ReturnType<typeof createApp>, password: string, headers = {}) =>
  app.request("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ password }),
  });

/** The `name=value` part of the Set-Cookie header, to send back. */
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

test("the right password signs in with a strict, httpOnly, Secure cookie", async () => {
  const res = await login(appWith(), PASSWORD);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const { csrfToken } = (await res.json()) as { csrfToken: string };
  expect(csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const cookie = res.headers.get("set-cookie") ?? "";
  expect(cookie).toStartWith("__Host-sti-admin=");
  for (const flag of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age=28800"]) {
    expect(cookie).toContain(flag);
  }
  // Only the ID's hash is stored, never the ID itself.
  const id = cookieOf(res).split("=")[1] ?? "";
  const stored = await handle.db.execute(sql`SELECT id_hash FROM admin_sessions`);
  expect(JSON.stringify(stored)).not.toContain(id);
});

test("a wrong password and no configured Admin get the same refusal", async () => {
  const wrong = await login(appWith(), "wrong");
  const unset = await login(appWith({ passwordHash: undefined }), PASSWORD);
  for (const res of [wrong, unset]) {
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toEqual({
      error: { code: "unauthorized", message: "Sign in as the Admin first." },
    });
  }
});

test("the login takes only a JSON body with the password", async () => {
  const app = appWith();
  const form = await app.request("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `password=${PASSWORD}`,
  });
  expect(form.status).toBe(400);
  const extra = await app.request("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD, user: "admin" }),
  });
  expect(extra.status).toBe(400);
  const huge = await login(app, "x".repeat(5000));
  expect(huge.status).toBe(400);
});

test("five wrong passwords lock the client out, even for the right one", async () => {
  const app = appWith();
  for (let i = 0; i < 5; i++) expect((await login(app, "wrong")).status).toBe(401);
  const locked = await login(app, PASSWORD);
  expect(locked.status).toBe(429);
  expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
});

test("a cross-site write is refused before the password is checked", async () => {
  const app = appWith();
  expect((await login(app, PASSWORD, { origin: "https://evil.example" })).status).toBe(403);
  expect((await login(app, PASSWORD, { origin: "null" })).status).toBe(403);
  expect((await login(app, PASSWORD, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  const sameSite = await login(app, PASSWORD, {
    origin: "http://localhost",
    "sec-fetch-site": "same-origin",
  });
  expect(sameSite.status).toBe(200);
});

test("Sec-Fetch-Site decides alone, so a proxy that rewrites Host does not block the Admin", async () => {
  const res = await login(appWith(), PASSWORD, {
    origin: "https://intel.example",
    host: "127.0.0.1:3000",
    "sec-fetch-site": "same-origin",
  });
  expect(res.status).toBe(200);
});

test("parallel wrong guesses still stop at five", async () => {
  // Two guesses at each of four server instances: one instance checks no more at a time.
  const apps = [appWith(), appWith(), appWith(), appWith()];
  const answers = await Promise.all([...apps, ...apps].map((app) => login(app, "wrong")));
  expect(answers.filter((r) => r.status === 401)).toHaveLength(5);
  expect(answers.filter((r) => r.status === 429)).toHaveLength(3);
});

test("a third password check at the same time is refused without counting as a failure", async () => {
  const app = appWith();
  let finish: (matches: boolean) => void = () => {};
  const result = new Promise<boolean>((resolve) => (finish = resolve));
  const blockedRows = async () =>
    JSON.stringify(
      await handle.db.execute(
        sql`SELECT count(*)::int FROM admin_sign_in WHERE event = 'login-blocked'`,
      ),
    );
  const blockedBefore = await blockedRows();
  const verify = spyOn(Bun.password, "verify").mockReturnValue(result);
  try {
    const running = [login(app, "wrong"), login(app, "wrong")];
    while (verify.mock.calls.length < 2) await Bun.sleep(1);
    const refused = await login(app, PASSWORD);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("1");
    finish(false);
    expect((await Promise.all(running)).map((r) => r.status)).toEqual([401, 401]);
  } finally {
    verify.mockRestore();
  }
  const failures = await handle.db.execute(
    sql`SELECT count FROM rate_limits WHERE key LIKE 'login-failure:%'`,
  );
  expect(JSON.stringify(failures)).toContain('"count":2');
  // Busy is not blocked: the sign-in log shows no lockout.
  expect(await blockedRows()).toBe(blockedBefore);
  // Both places are free again.
  expect((await login(app, PASSWORD)).status).toBe(200);
});

test("the session answers with its CSRF token; logout needs that token", async () => {
  const app = appWith();
  const signedIn = await login(app, PASSWORD);
  const { csrfToken } = (await signedIn.json()) as { csrfToken: string };
  const cookie = cookieOf(signedIn);

  const session = await app.request("/api/admin/session", { headers: { cookie } });
  expect(session.status).toBe(200);
  expect(session.headers.get("cache-control")).toBe("no-store");
  expect(await session.json()).toEqual({ csrfToken });

  const noToken = await app.request("/api/admin/logout", { method: "POST", headers: { cookie } });
  expect(noToken.status).toBe(403);
  const badToken = await app.request("/api/admin/logout", {
    method: "POST",
    // Another last character: the token itself may end in "A".
    headers: {
      cookie,
      "x-csrf-token": `${csrfToken.slice(0, -1)}${csrfToken.endsWith("A") ? "B" : "A"}`,
    },
  });
  expect(badToken.status).toBe(403);

  const out = await app.request("/api/admin/logout", {
    method: "POST",
    headers: { cookie, "x-csrf-token": csrfToken },
  });
  expect(out.status).toBe(204);
  expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
  const after = await app.request("/api/admin/session", { headers: { cookie } });
  expect(after.status).toBe(401);
});

test("Admin-only routes refuse anyone without a live session", async () => {
  const app = appWith();
  for (const cookie of ["", "__Host-sti-admin=made-up", `__Host-sti-admin=${"A".repeat(43)}`]) {
    const res = await app.request("/api/admin/session", { headers: { cookie } });
    expect(res.status).toBe(401);
  }
  expect((await app.request("/api/admin/anything")).status).toBe(401);
  expect((await app.request("/api/admin/logout", { method: "POST" })).status).toBe(401);
});

test("for a plain-http host the cookie drops Secure and the __Host- prefix", async () => {
  const res = await login(appWith({ cookieSecure: false }), PASSWORD);
  const cookie = res.headers.get("set-cookie") ?? "";
  expect(cookie).toStartWith("sti-admin=");
  expect(cookie).not.toContain("Secure");
  expect(cookie).toContain("HttpOnly");
});
