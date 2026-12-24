import { describe, expect, test } from "bun:test";
import { type LogEntry, Secret } from "@sti/core";
import { createErrorSender } from "./send-errors-to-dsn.ts";

const entry: LogEntry = {
  time: "2026-01-02T03:04:05.000Z",
  level: "error",
  message: "Request failed",
  fields: { component: "http", route: "/api/x", error: { name: "TypeError", message: "boom" } },
};
const dsn = new Secret("https://pub123@errors.example.org/sub/42");

describe("createErrorSender", () => {
  test("posts one Sentry envelope to the DSN's project", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const sendError = createErrorSender({
      dsn,
      environment: "test",
      fetch: async (url, init) => {
        calls.push({ url, init });
        return new Response(null, { status: 200 });
      },
    });
    sendError(entry);
    await Bun.sleep(0);
    expect(calls[0]?.url).toBe("https://errors.example.org/sub/api/42/envelope/");
    expect(
      (calls[0]?.init.headers as Record<string, string> | undefined)?.["X-Sentry-Auth"],
    ).toContain("sentry_key=pub123");
    const [, , event] = String(calls[0]?.init.body).split("\n");
    expect(JSON.parse(event ?? "")).toMatchObject({
      level: "error",
      environment: "test",
      logger: "http",
      message: { formatted: "Request failed" },
      exception: { values: [{ type: "TypeError", value: "boom" }] },
      extra: { route: "/api/x" },
    });
  });

  test("fails quietly when the endpoint is down, and reports the failure by name", async () => {
    const failures: string[] = [];
    const sendError = createErrorSender({
      dsn,
      environment: "test",
      fetch: async () => {
        throw new TypeError("connection refused");
      },
      onSendFailure: (reason) => failures.push(reason),
    });
    expect(() => sendError(entry)).not.toThrow();
    await Bun.sleep(0);
    expect(failures).toEqual(["TypeError"]);
  });

  test("drops entries past the per-minute cap and while too many sends are open", async () => {
    let calls = 0;
    let time = 0;
    const hanging = createErrorSender({
      dsn,
      environment: "test",
      maxInFlight: 2,
      fetch: () => {
        calls += 1;
        return new Promise<Response>(() => {});
      },
    });
    for (let i = 0; i < 5; i++) hanging(entry);
    expect(calls).toBe(2);

    calls = 0;
    const capped = createErrorSender({
      dsn,
      environment: "test",
      maxPerMinute: 3,
      now: () => time,
      fetch: async () => {
        calls += 1;
        return new Response(null);
      },
    });
    for (let i = 0; i < 5; i++) capped(entry);
    time = 60_000;
    capped(entry);
    await Bun.sleep(0);
    expect(calls).toBe(4);
  });
});
