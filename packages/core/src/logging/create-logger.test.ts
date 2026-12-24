import { describe, expect, test } from "bun:test";
import { Secret } from "../config/secret.ts";
import { createLogger, type LogEntry, redactLogValue } from "./create-logger.ts";

const now = () => new Date("2026-01-02T03:04:05.000Z");

function capture(options: Parameters<typeof createLogger>[0] = {}) {
  const lines: string[] = [];
  const errors: LogEntry[] = [];
  const logger = createLogger({
    now,
    write: (line) => lines.push(line),
    onError: (entry) => errors.push(entry),
    ...options,
  });
  return { logger, lines, errors };
}

describe("createLogger", () => {
  test("writes one JSON line per entry, with child fields", () => {
    const { logger, lines } = capture();
    logger.child({ component: "sync", sourceId: "nvd" }).info("Sync ok", { inserted: 3 });
    expect(JSON.parse(lines[0] ?? "")).toEqual({
      time: "2026-01-02T03:04:05.000Z",
      level: "info",
      message: "Sync ok",
      component: "sync",
      sourceId: "nvd",
      inserted: 3,
    });
  });

  test("drops entries below the level", () => {
    const { logger, lines } = capture({ level: "warn" });
    logger.debug("a");
    logger.info("b");
    logger.warn("c");
    logger.error("d");
    expect(lines.map((l) => JSON.parse(l).message)).toEqual(["c", "d"]);
  });

  test("passes only error entries to onError, and survives a failing writer or sink", () => {
    const { logger, errors } = capture();
    logger.warn("not reported");
    logger.error("reported", { error: new TypeError("boom") });
    expect(errors.map((e) => e.message)).toEqual(["reported"]);
    expect(errors[0]?.fields["error"]).toMatchObject({ name: "TypeError", message: "boom" });

    const broken = createLogger({
      write: () => {
        throw new Error("stdout closed");
      },
      onError: () => {
        throw new Error("sink down");
      },
    });
    expect(() => broken.error("still fine")).not.toThrow();
  });

  test("never logs secrets, IPs or emails (ADR-0022)", () => {
    const { logger, lines } = capture();
    logger.info("signed in as ana@example.org", {
      key: new Secret("k-123"),
      apiKey: "k-456",
      authorization: "Bearer t-789",
      cookie: "sid=abc",
      ip: "203.0.113.9",
      nested: { password: "hunter2", url: "postgres://sti:pw-000@db/sti" },
      error: new Error("failed for bob@example.org"),
    });
    const line = lines[0] ?? "";
    for (const leak of ["k-123", "k-456", "t-789", "sid=abc", "203.0.113.9", "hunter2", "pw-000"]) {
      expect(line).not.toContain(leak);
    }
    expect(line).not.toContain("@example.org");
    expect(line).toContain("postgres://sti:[redacted]@db/sti");
  });

  test("writes readable lines in the pretty format", () => {
    const { logger, lines } = capture({ format: "pretty" });
    logger.child({ component: "sync" }).warn("slow", { seconds: 12 });
    expect(lines[0]).toBe("03:04:05 WARN  [sync] slow seconds=12");
  });

  test("stops at a fixed depth on cyclic values", () => {
    const loop: Record<string, unknown> = {};
    loop["self"] = loop;
    expect(JSON.stringify(redactLogValue(loop))).toContain("[too deep]");
  });
});

test("an Error whose cause is itself, IPv4 addresses and query parameters never break or leak", () => {
  const lines: string[] = [];
  const log = createLogger({ write: (line) => lines.push(line) });
  const loop = new Error("Failed query: insert into rate_limits\nparams: pages:198.51.100.7,60000");
  loop.cause = loop;
  log.error("Request from 203.0.113.9 failed", { error: loop });
  const line = lines[0] ?? "";
  expect(line).toContain("[too deep]");
  expect(line).not.toContain("198.51.100.7");
  expect(line).not.toContain("203.0.113.9");
  expect(line).toContain("[ip]");
});
