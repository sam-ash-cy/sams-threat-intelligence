import type { Context, MiddlewareHandler } from "hono";
import { apiErrorResponse } from "./api-error-response.ts";

/**
 * Per-IP rate limit for the public API (ADR-0015, ADR-0022): at most
 * `requestsPerMinute` requests in each fixed one-minute window per client IP.
 *
 * The client IP is the socket address, unless `trustedProxyIpHeader` names
 * the header the site's own proxy or CDN sets (such as `CF-Connecting-IP`).
 * `X-Forwarded-For` is never trusted on its own: any client can send it. When
 * the header holds a list, the right-most entry (the one the proxy added) is used.
 * IPs are kept in memory only, never stored or logged.
 *
 * shortcut: counts live in this process's memory, so each instance limits on
 * its own; move them to shared state (Postgres or Redis) before running more
 * than one instance.
 */

const WINDOW_MS = 60_000;
/** Most IPs tracked at once, so a flood of addresses cannot exhaust memory. */
export const MAX_TRACKED_IPS = 10_000;

export interface RateLimitSettings {
  readonly requestsPerMinute: number;
  readonly trustedProxyIpHeader?: string | undefined;
  /** The clock; tests pass their own. */
  readonly now?: () => number;
  /** Where counts are kept, per IP; tests pass their own to inspect it. */
  readonly windows?: Map<string, unknown>;
}

export function limitRequestsPerIp(settings: RateLimitSettings): MiddlewareHandler {
  const now = settings.now ?? Date.now;
  // Map order is insertion order: re-inserting on each new window keeps the oldest first.
  const windows =
    (settings.windows as Map<string, { startedAt: number; count: number }> | undefined) ??
    new Map<string, { startedAt: number; count: number }>();

  return async (c, next) => {
    const ip = rateLimitKey(clientIp(c, settings.trustedProxyIpHeader));
    const time = now();
    let window = windows.get(ip);
    if (window === undefined || time - window.startedAt >= WINDOW_MS) {
      windows.delete(ip);
      evictOldest(windows, time);
      window = { startedAt: time, count: 0 };
      windows.set(ip, window);
    }
    window.count += 1;
    if (window.count > settings.requestsPerMinute) {
      const seconds = Math.max(1, Math.ceil((window.startedAt + WINDOW_MS - time) / 1000));
      c.header("Retry-After", String(seconds));
      return apiErrorResponse(c, 429, "rate-limited");
    }
    await next();
  };
}

/** Drops ended windows from the front, then the oldest ones while the map is full. */
function evictOldest(windows: Map<string, { startedAt: number }>, time: number) {
  for (const [ip, window] of windows) {
    if (time - window.startedAt < WINDOW_MS && windows.size < MAX_TRACKED_IPS) break;
    windows.delete(ip);
  }
}

export function clientIp(c: Context, trustedProxyIpHeader: string | undefined): string {
  // In a list such as X-Forwarded-For, only the right-most entry was added by
  // the trusted proxy; entries to its left come from the client and can be faked.
  const fromProxy =
    trustedProxyIpHeader === undefined
      ? undefined
      : c.req.header(trustedProxyIpHeader)?.split(",").at(-1)?.trim();
  if (fromProxy !== undefined && fromProxy !== "") return fromProxy.slice(0, 100);
  // Bun.serve passes its server as Hono's env; app.request() in tests passes none.
  const server = c.env as
    | { requestIP?: (request: Request) => { address: string } | null }
    | undefined;
  return server?.requestIP?.(c.req.raw)?.address ?? "unknown";
}

/**
 * One connection usually gets a whole IPv6 /64, so an IPv6 client is counted by
 * its /64; an IPv4-mapped address counts as its IPv4 address.
 */
export function rateLimitKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1] !== undefined) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  const groups = [...left, ...zeros, ...right].slice(0, 4);
  return `${groups.map((g) => g.toLowerCase().replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
