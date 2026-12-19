import { afterAll, describe, expect, test } from "bun:test";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { isLoopback, NetworkBlockedError } from "./block-network.ts";

// The guard is installed by the bunfig.toml preload, as for every test file.
describe("network guard (ADR-0021)", () => {
  test("fetch to the internet fails before any request is sent", async () => {
    expect(fetch("https://example.com/")).rejects.toBeInstanceOf(NetworkBlockedError);
    expect(fetch(new URL("https://api.osv.dev/v1/query"))).rejects.toThrow(/blocked in tests/);
    expect(fetch(new Request("https://nvd.nist.gov/"))).rejects.toThrow(NetworkBlockedError);
  });

  test("raw sockets and WebSockets to the internet are blocked", () => {
    expect(() =>
      Bun.connect({ hostname: "example.com", port: 443, socket: { data() {} } }),
    ).toThrow(NetworkBlockedError);
    expect(() => net.connect(443, "example.com")).toThrow(NetworkBlockedError);
    expect(() => net.connect({ host: "example.com", port: 80 })).toThrow(NetworkBlockedError);
    expect(() => new WebSocket("wss://example.com/")).toThrow(NetworkBlockedError);
    expect(() => https.get("https://example.com/")).toThrow(NetworkBlockedError);
    expect(() => http.request({ hostname: "example.com", path: "/" })).toThrow(NetworkBlockedError);
  });

  describe("loopback stays allowed", () => {
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("ok") });
    afterAll(() => server.stop(true));

    test("fetch to a local server works", async () => {
      const response = await fetch(`http://127.0.0.1:${server.port}/`);
      expect(await response.text()).toBe("ok");
    });
  });

  test.each([
    ["localhost", true],
    ["127.0.0.1", true],
    ["::1", true],
    ["LOCALHOST", true],
    ["example.com", false],
    [undefined, false],
  ])("isLoopback(%p) = %p", (host, expected) => {
    expect(isLoopback(host)).toBe(expected);
  });
});
