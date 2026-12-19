/**
 * Blocks real network access in tests (ADR-0021). Source adapters are tested
 * against recorded responses kept as files (ADR-0013); a test that reaches the
 * internet is flaky, slow and may leak data, so it fails loudly instead.
 *
 * Loopback stays allowed so a test may start a local server.
 */

import http from "node:http";
import https from "node:https";
import net from "node:net";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export class NetworkBlockedError extends Error {
  constructor(target: string) {
    super(
      `Real network access is blocked in tests (ADR-0021): ${target}. ` +
        "Use a recorded fixture or inject a fake fetch.",
    );
    this.name = "NetworkBlockedError";
  }
}

function hostOf(input: unknown): string | undefined {
  try {
    if (input instanceof Request) return new URL(input.url).hostname;
    if (input instanceof URL) return input.hostname;
    if (typeof input === "string") return new URL(input).hostname;
  } catch {
    return undefined;
  }
  return undefined;
}

export function isLoopback(host: string | undefined): boolean {
  return host !== undefined && LOOPBACK.has(host.toLowerCase());
}

let installed = false;

export function blockNetwork(): void {
  if (installed) return;
  installed = true;

  const realFetch = globalThis.fetch;
  const guardedFetch = (input: unknown, init?: RequestInit) => {
    const host = hostOf(input);
    if (!isLoopback(host)) {
      return Promise.reject(new NetworkBlockedError(`fetch ${host ?? String(input)}`));
    }
    return realFetch(input as Request, init);
  };
  globalThis.fetch = Object.assign(guardedFetch, realFetch) as typeof fetch;

  const realConnect = Bun.connect;
  Bun.connect = ((options: { hostname?: string; unix?: string }) => {
    if (options.unix === undefined && !isLoopback(options.hostname)) {
      throw new NetworkBlockedError(`Bun.connect ${options.hostname ?? "?"}`);
    }
    return realConnect(options as Parameters<typeof Bun.connect>[0]);
  }) as typeof Bun.connect;

  const RealWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = class extends RealWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      const host = hostOf(url);
      if (!isLoopback(host)) throw new NetworkBlockedError(`WebSocket ${host ?? String(url)}`);
      super(url, protocols);
    }
  } as typeof WebSocket;

  // node:net (and so node:http, node:tls and most npm clients) goes through these.
  const hostFromNetArgs = (args: unknown[]): string | undefined => {
    const [first, second] = args;
    if (typeof first === "number") return typeof second === "string" ? second : "localhost";
    if (typeof first === "object" && first !== null && !("path" in first)) {
      return (first as { host?: string }).host ?? "localhost";
    }
    return undefined; // a Unix socket path: allowed
  };
  const guard = <F extends (...args: never[]) => unknown>(name: string, real: F): F =>
    function guarded(this: unknown, ...args: unknown[]) {
      const host = hostFromNetArgs(args);
      if (host !== undefined && !isLoopback(host)) {
        throw new NetworkBlockedError(`${name} ${host}`);
      }
      return Reflect.apply(real, this, args);
    } as unknown as F;

  net.Socket.prototype.connect = guard("socket", net.Socket.prototype.connect);
  net.connect = guard("net.connect", net.connect);
  net.createConnection = guard("net.createConnection", net.createConnection);

  // Bun's node:http client does not use node:net, so guard it directly.
  const hostFromHttpArgs = (args: unknown[]): string | undefined => {
    const [first] = args;
    if (typeof first === "string" || first instanceof URL) return hostOf(first);
    if (typeof first === "object" && first !== null) {
      const o = first as { hostname?: string; host?: string; socketPath?: string };
      if (o.socketPath !== undefined) return undefined;
      return o.hostname ?? o.host?.replace(/:\d+$/, "") ?? "localhost";
    }
    return "localhost";
  };
  for (const [name, mod] of [
    ["http", http],
    ["https", https],
  ] as const) {
    for (const method of ["request", "get"] as const) {
      const real = mod[method];
      mod[method] = function guarded(this: unknown, ...args: unknown[]) {
        const host = hostFromHttpArgs(args);
        if (host !== undefined && !isLoopback(host)) {
          throw new NetworkBlockedError(`${name}.${method} ${host}`);
        }
        return Reflect.apply(real, this, args);
      } as typeof real;
    }
  }
}
