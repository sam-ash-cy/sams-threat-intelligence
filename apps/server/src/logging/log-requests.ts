import { type Logger, silentLogger } from "@sti/core";
import type { Context, MiddlewareHandler } from "hono";
import { routePath } from "hono/route";

declare module "hono" {
  interface ContextVariableMap {
    /** This request's logger: the app's, with `requestId` (ADR-0072). */
    log: Logger;
  }
}

const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;
// Docker's health check and hashed files would drown out everything else.
const QUIET_PATH = /^\/(health(\/|$)|assets\/)/;

/**
 * Gives each request an ID (the caller's `X-Request-Id` when it looks like one,
 * else a new UUID), echoes it in the response, puts a logger carrying it on the
 * context, and logs one line per request: method, route pattern, path, status
 * and duration. Never the query, the IP or any header (ADR-0022).
 */
export function logRequests(logger: Logger): MiddlewareHandler {
  return async (c, next) => {
    const sent = c.req.header("x-request-id");
    const requestId = sent !== undefined && REQUEST_ID.test(sent) ? sent : crypto.randomUUID();
    const log = logger.child({ requestId });
    c.set("log", log);
    const startedAt = performance.now();
    await next();
    c.header("X-Request-Id", requestId);
    const status = c.res.status;
    const fields = {
      method: c.req.method,
      // The last matched handler's pattern, such as `/api/products/:slug`.
      route: routePath(c, -1),
      path: c.req.path,
      status,
      durationMs: Math.round(performance.now() - startedAt),
    };
    if (status >= 500) log.warn("Request answered with a server error", fields);
    else if (QUIET_PATH.test(c.req.path)) log.debug("Request", fields);
    else log.info("Request", fields);
  };
}

/** The request's logger; silent where `logRequests` did not run, as in route tests. */
export function requestLog(c: Context): Logger {
  return c.get("log") ?? silentLogger;
}
