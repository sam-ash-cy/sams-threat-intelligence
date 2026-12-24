import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { createTestDb } from "@sti/db/testing";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  limitRequestsPerIp,
  type RateLimitSettings,
  rateLimitKey,
} from "./limit-requests-per-ip.ts";

const handle = await createTestDb();
afterAll(() => handle.close());
beforeEach(() => handle.db.execute(sql`TRUNCATE rate_limits`));

/** A clock tests move by hand. */
function testClock() {
  let time = Date.parse("2026-12-20T12:00:00Z");
  return { now: () => time, advance: (ms: number) => (time += ms) };
}

function appWith(settings: RateLimitSettings) {
  return new Hono().use(limitRequestsPerIp(handle.db, settings)).get("/", (c) => c.text("ok"));
}

const get = (app: Hono, headers: Record<string, string> = {}) => app.request("/", { headers });

describe("limitRequestsPerIp", () => {
  test("answers 429 with the error body, Retry-After and no-store over the limit", async () => {
    const clock = testClock();
    const app = appWith({ requestsPerMinute: 2, now: clock.now });
    expect((await get(app)).status).toBe(200);
    expect((await get(app)).status).toBe(200);
    clock.advance(15_000);
    const limited = await get(app);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("45");
    expect(limited.headers.get("Cache-Control")).toBe("no-store");
    expect(await limited.json()).toEqual({
      error: { code: "rate-limited", message: "Too many requests. Try again later." },
    });
  });

  test("starts a new window after a minute", async () => {
    const clock = testClock();
    const app = appWith({ requestsPerMinute: 1, now: clock.now });
    expect((await get(app)).status).toBe(200);
    expect((await get(app)).status).toBe(429);
    clock.advance(59_999);
    expect((await get(app)).status).toBe(429);
    clock.advance(1);
    expect((await get(app)).status).toBe(200);
  });

  test("counts each IP in the trusted header on its own", async () => {
    const app = appWith({
      requestsPerMinute: 1,
      trustedProxyIpHeader: "CF-Connecting-IP",
      now: testClock().now,
    });
    expect((await get(app, { "CF-Connecting-IP": "203.0.113.1" })).status).toBe(200);
    expect((await get(app, { "CF-Connecting-IP": "203.0.113.1" })).status).toBe(429);
    expect((await get(app, { "CF-Connecting-IP": "203.0.113.2" })).status).toBe(200);
  });

  test("takes the right-most entry of a list header, the one the proxy added", async () => {
    const app = appWith({
      requestsPerMinute: 1,
      trustedProxyIpHeader: "X-Forwarded-For",
      now: testClock().now,
    });
    expect((await get(app, { "X-Forwarded-For": "1.1.1.1, 203.0.113.1" })).status).toBe(200);
    // A client changing the left part it controls is still the same IP.
    expect((await get(app, { "X-Forwarded-For": "2.2.2.2, 203.0.113.1" })).status).toBe(429);
    expect((await get(app, { "X-Forwarded-For": "1.1.1.1, 203.0.113.2" })).status).toBe(200);
  });

  test("counts IPv6 addresses in one /64 as one client", async () => {
    const app = appWith({
      requestsPerMinute: 1,
      trustedProxyIpHeader: "CF-Connecting-IP",
      now: testClock().now,
    });
    expect((await get(app, { "CF-Connecting-IP": "2001:db8:1:2::1" })).status).toBe(200);
    expect((await get(app, { "CF-Connecting-IP": "2001:db8:1:2:ffff::9" })).status).toBe(429);
    expect((await get(app, { "CF-Connecting-IP": "2001:db8:1:3::1" })).status).toBe(200);
  });

  test("ignores X-Forwarded-For when no header is trusted", async () => {
    const app = appWith({ requestsPerMinute: 1, now: testClock().now });
    expect((await get(app, { "X-Forwarded-For": "203.0.113.1" })).status).toBe(200);
    expect((await get(app, { "X-Forwarded-For": "203.0.113.2" })).status).toBe(429);
  });

  test("shares counts between instances and keeps named limits apart", async () => {
    const now = testClock().now;
    const first = appWith({ requestsPerMinute: 1, now });
    const second = appWith({ requestsPerMinute: 1, now });
    expect((await get(first)).status).toBe(200);
    expect((await get(second)).status).toBe(429);
    const login = new Hono()
      .use(limitRequestsPerIp(handle.db, { requestsPerMinute: 1, now }, "admin-login"))
      .get("/", (c) => c.text("ok"));
    expect((await get(login)).status).toBe(200);
  });

  test("deletes ended windows once a minute", async () => {
    const clock = testClock();
    const app = appWith({
      requestsPerMinute: 5,
      trustedProxyIpHeader: "CF-Connecting-IP",
      now: clock.now,
    });
    await get(app, { "CF-Connecting-IP": "203.0.113.1" });
    clock.advance(60_000);
    await get(app, { "CF-Connecting-IP": "203.0.113.2" });
    const result = await handle.db.execute(sql`SELECT key FROM rate_limits`);
    expect((result as unknown as { rows: unknown[] }).rows).toEqual([{ key: "api:203.0.113.2" }]);
  });
});

describe("rateLimitKey", () => {
  test("keeps IPv4 and keys IPv6 by its /64", () => {
    expect(rateLimitKey("203.0.113.7")).toBe("203.0.113.7");
    expect(rateLimitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(rateLimitKey("2001:0DB8:0001:0002:0003:0004:0005:0006")).toBe("2001:db8:1:2::/64");
    expect(rateLimitKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(rateLimitKey("2001:db8:1:2::")).toBe("2001:db8:1:2::/64");
    expect(rateLimitKey("::1")).toBe("0:0:0:0::/64");
    expect(rateLimitKey("unknown")).toBe("unknown");
  });
});
