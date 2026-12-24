import { afterAll, beforeEach, expect, test } from "bun:test";
import { createLogger, type LogEntry } from "@sti/core";
import { createTestDb } from "@sti/db/testing";
import { sql } from "drizzle-orm";
import { createApp } from "../create-app.ts";
import { CLIENT_ERRORS_PER_MINUTE } from "./create-client-error-routes.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

let time = new Date("2026-12-24T12:00:00Z").getTime();
const lines: string[] = [];
const reported: LogEntry[] = [];

beforeEach(async () => {
  await handle.db.execute(sql`TRUNCATE rate_limits`);
  lines.length = 0;
  reported.length = 0;
  time += 120_000;
});

const site = createApp(handle.db, {
  websiteDir: "/nonexistent",
  rateLimit: { requestsPerMinute: 1000, now: () => time },
  logger: createLogger({ write: (line) => lines.push(line), onError: (e) => reported.push(e) }),
});

const report = (body: unknown, contentType = "application/json") =>
  site.request("/api/client-errors", {
    method: "POST",
    headers: { "content-type": contentType, cookie: "sti_admin=abc" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const valid = {
  kind: "render",
  message: "TypeError: x is undefined",
  stack: "at Page (app.js:1:2)",
  path: "/products/nginx",
};

test("logs a website error at error level, so error reporting gets it", async () => {
  const response = await report(valid);
  expect(response.status).toBe(204);
  expect(reported).toHaveLength(1);
  expect(reported[0]?.fields).toMatchObject({
    component: "website",
    kind: "render",
    page: "/products/nginx",
    error: { message: "TypeError: x is undefined", stack: "at Page (app.js:1:2)" },
  });
  expect(lines.join("\n")).not.toContain("sti_admin=abc");
});

test("refuses bad, unknown-field, oversized and non-JSON bodies", async () => {
  expect((await report({ ...valid, kind: "other" })).status).toBe(400);
  expect((await report({ ...valid, cookie: "x" })).status).toBe(400);
  expect((await report({ ...valid, path: "https://evil.example/" })).status).toBe(400);
  expect((await report({ ...valid, stack: "x".repeat(9_000) })).status).toBe(400);
  expect((await report(JSON.stringify(valid), "text/plain")).status).toBe(400);
  expect(reported).toHaveLength(0);
});

test("is rate-limited per IP", async () => {
  const statuses: number[] = [];
  for (let i = 0; i <= CLIENT_ERRORS_PER_MINUTE; i++) statuses.push((await report(valid)).status);
  expect(statuses.at(-1)).toBe(429);
  expect(reported).toHaveLength(CLIENT_ERRORS_PER_MINUTE);
  expect(lines.some((l) => l.includes("Rate limit hit"))).toBeTrue();
});

test("logs one line per request with an ID it echoes back", async () => {
  const response = await site.request("/api/nope", { headers: { "x-request-id": "req-12345678" } });
  expect(response.headers.get("x-request-id")).toBe("req-12345678");
  const line = JSON.parse(lines.find((l) => l.includes('"Request"')) ?? "{}");
  expect(line).toMatchObject({ component: "http", requestId: "req-12345678", status: 404 });
});
