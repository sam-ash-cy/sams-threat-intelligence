import { expect, test } from "bun:test";
import { shutDownServer } from "./shut-down-server.ts";

function aServerWithAHungRequest() {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => new Promise<Response>(() => {}),
  });
  const request = fetch(server.url).then(
    () => "answered",
    () => "cut off",
  );
  return { server, request };
}

test("stops the Syncs at once, cuts off a hung request, then closes the databases", async () => {
  const steps: string[] = [];
  const { server, request } = aServerWithAHungRequest();
  await Bun.sleep(50); // the request is open
  await shutDownServer({
    server: {
      stop: async (force) => {
        steps.push(force === true ? "cut off requests" : "stop listening");
        await server.stop(force);
      },
    },
    syncs: { stop: async () => void steps.push("syncs stopped") },
    databases: [
      { close: async () => void steps.push("first closed") },
      { close: async () => void steps.push("second closed") },
    ],
    requestsMs: 100,
  });
  expect(await request).toBe("cut off");
  expect(steps).toEqual([
    "stop listening",
    "syncs stopped",
    "cut off requests",
    "first closed",
    "second closed",
  ]);
});

test("does not wait for ever on a database that is still running a query", async () => {
  const forced: unknown[] = [];
  await shutDownServer({
    server: { stop: async (force) => void forced.push(force) },
    syncs: { stop: async () => {} },
    databases: [{ close: () => new Promise(() => {}) }],
    requestsMs: 20,
    databasesMs: 20,
  });
  await Bun.sleep(40);
  // With no request open, nothing is cut off afterwards.
  expect(forced).toEqual([undefined]);
});
