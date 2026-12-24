import { countRateLimitHit, type Database, deleteEndedRateLimits } from "@sti/db";
import type { Context, MiddlewareHandler } from "hono";
import { requestLog } from "../logging/log-requests.ts";
import { apiErrorResponse } from "./api-error-response.ts";

/**
 * Per-IP rate limit for the public API (ADR-0015, ADR-0022): at most
 * `requestsPerMinute` requests in each fixed one-minute window per client IP.
 *
 * The client IP is the socket address, unless `trustedProxyIpHeader` names
 * the header the site's own proxy or CDN sets (such as `CF-Connecting-IP`).
 * `X-Forwarded-For` is never trusted on its own: any client can send it. When
 * the header holds a list, the right-most entry (the one the proxy added) is used.
 *
 * Counts live in Postgres, so every server instance shares them (ADR-0055).
 * The key holds the IP only until its window ends; IPs are never logged.
 */

const WINDOW_MS = 60_000;

export interface RateLimitSettings {
  readonly requestsPerMinute: number;
  readonly trustedProxyIpHeader?: string | undefined;
  /** The clock; tests pass their own. */
  readonly now?: () => number;
}

/** `name` keeps limits apart that count the same IPs, such as the API and the Admin login. */
export function limitRequestsPerIp(
  db: Database,
  settings: RateLimitSettings,
  name = "api",
): MiddlewareHandler {
  const now = settings.now ?? Date.now;
  let lastSweep = Number.NEGATIVE_INFINITY;
  // At most one log line a minute per kind, so a flood or an outage cannot flood the log.
  const loggedAt = { limited: Number.NEGATIVE_INFINITY, failed: Number.NEGATIVE_INFINITY };
  const sampled = (kind: keyof typeof loggedAt, time: number) => {
    if (time - loggedAt[kind] < WINDOW_MS) return false;
    loggedAt[kind] = time;
    return true;
  };

  return async (c, next) => {
    const ip = rateLimitKey(clientIp(c, settings.trustedProxyIpHeader));
    const time = now();
    let window: { count: number; windowEndsAt: number };
    try {
      if (time - lastSweep >= WINDOW_MS) {
        // Once a minute per process, so ended windows never pile up.
        lastSweep = time;
        await deleteEndedRateLimits(db, time);
      }
      window = await countRateLimitHit(db, `${name}:${ip}`, WINDOW_MS, time);
    } catch (error) {
      // Fails open: with the database down there is nothing left to protect, and
      // pages still answer (ADR-0050). The Admin lockout counts itself and fails closed.
      if (sampled("failed", time)) {
        // Only the name: the failed query's parameters hold the client's address.
        const errorName = error instanceof Error ? error.name : typeof error;
        requestLog(c).error("Rate limit not counted, request let through", {
          limit: name,
          error: { name: errorName },
        });
      }
      return next();
    }
    if (window.count > settings.requestsPerMinute) {
      const seconds = Math.max(1, Math.ceil((window.windowEndsAt - time) / 1000));
      c.header("Retry-After", String(seconds));
      if (sampled("limited", time)) {
        requestLog(c).warn("Rate limit hit (logged once a minute per limit)", { limit: name });
      }
      return apiErrorResponse(c, 429, "rate-limited");
    }
    await next();
  };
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
