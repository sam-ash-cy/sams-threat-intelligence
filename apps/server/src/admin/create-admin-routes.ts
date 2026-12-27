import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  ADMIN_CSRF_HEADER,
  adminLoginRequestSchema,
  adminSessionResponseSchema,
  HOUR_MS,
  MAX_CATALOG_EDIT_BYTES,
  MAX_LOGO_BYTES,
  type Secret,
} from "@sti/core";
import {
  type AdminSessionLimits,
  clearRateLimit,
  countRateLimitHit,
  type Database,
  deleteAdminSession,
  deleteEndedAdminSessions,
  recordAdminSignIn,
  saveAdminSession,
  sessionRefOf,
  useLiveAdminSession,
} from "@sti/db";
import type { ServerSyncs } from "@sti/sync";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { apiErrorResponse } from "../api/api-error-response.ts";
import {
  clientIp,
  limitRequestsPerIp,
  type RateLimitSettings,
  rateLimitKey,
} from "../api/limit-requests-per-ip.ts";
import { requestLog } from "../logging/log-requests.ts";
import type { SiteIdentityStore } from "../site/site-identity-store.ts";
import { addAdminCatalogRoutes } from "./add-admin-catalog-routes.ts";
import { addAdminReviewRoutes } from "./add-admin-review-routes.ts";
import { addAdminSignInRoutes } from "./add-admin-sign-in-routes.ts";
import { addAdminSiteRoutes } from "./add-admin-site-routes.ts";
import { addAdminThreatRoutes } from "./add-admin-threat-routes.ts";
import { checkAdminPassword } from "./check-admin-password.ts";
import { signInRequestDetails } from "./sign-in-request-details.ts";

export interface AdminSettings {
  /** The Admin's argon2id hash; unset, the login refuses every password. */
  readonly passwordHash?: Secret | undefined;
  /** Send the cookie only over https. Turn off only for a plain-http host that is not localhost. */
  readonly cookieSecure?: boolean;
  /** The server's Syncs, for "Sync now"; unset, every Source answers 404. */
  readonly syncs?: Pick<ServerSyncs, "syncSourceNow" | "askedRuns"> | undefined;
}

/** A session ends after 30 minutes unused, or 8 hours after login. */
export const ADMIN_SESSION_LIMITS: AdminSessionLimits = {
  idleMs: 30 * 60_000,
  maxAgeMs: 8 * HOUR_MS,
};
/** Most login attempts one client may make per minute, before the lockout counts failures. */
export const ADMIN_LOGINS_PER_MINUTE = 10;
/** Password checks running at once: argon2id takes 64 MB for each, so a flood could use up the memory. */
const MAX_PASSWORD_CHECKS = 2;
/**
 * The login lockout: after this many wrong passwords from one client
 * within the window, that client is refused until the window ends. Counted in
 * Postgres, so every server instance shares it.
 */
const LOCKOUT = { maxFailures: 5, windowMs: 15 * 60_000 };

/** 32 random bytes as base64url: the session ID and CSRF token format. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const SAFE_METHOD = /^(GET|HEAD)$/;
const CATALOG_PATH = /\/catalog(\/|$)/;
const LOGO_PATH = /\/site-settings\/logo$/;

export type AdminEnv = {
  Variables: {
    adminSession: { idHash: string; csrfToken: string };
    /** Set once the login handler has written its sign-in row. */
    signInRecorded?: true;
  };
};

/**
 * The Admin API under `/api/admin`:
 *
 *   POST /login    { password } → sets the session cookie, answers { csrfToken }
 *   GET  /session  { csrfToken } while signed in, else 401
 *   POST /logout   deletes the session
 *   ...            the sign-in log, in add-admin-sign-in-routes.ts
 *   ...            the review queue, Sources and audit log, in add-admin-review-routes.ts
 *   ...            the Catalog editor, in add-admin-catalog-routes.ts
 *
 * Every route after the guard below is Admin-only: it needs a live session,
 * and a state-changing one also needs the session's CSRF token in the
 * `x-csrf-token` header.
 */
export function createAdminRoutes(
  db: Database,
  settings: AdminSettings,
  rateLimit: RateLimitSettings,
  site: SiteIdentityStore,
) {
  const admin = new Hono<AdminEnv>();
  const clock = rateLimit.now ?? Date.now;
  const secure = settings.cookieSecure ?? true;
  // `__Host-` makes browsers refuse the cookie unless it is Secure, path / and host-only.
  const cookieName = secure ? "__Host-sti-admin" : "sti-admin";

  // Never cached, by a browser or a CDN.
  admin.use(async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  admin.use(limitRequestsPerIp(db, rateLimit, "admin"));
  // Small bodies only, except the Catalog editor's YAML (its JSON escaping included).
  const onError = (c: Context) => apiErrorResponse(c, 400, "invalid-request");
  const smallBody = bodyLimit({ maxSize: 4096, onError });
  const catalogBody = bodyLimit({ maxSize: 2 * MAX_CATALOG_EDIT_BYTES, onError });
  const logoBody = bodyLimit({ maxSize: MAX_LOGO_BYTES, onError });
  admin.use((c, next) =>
    (CATALOG_PATH.test(c.req.path)
      ? catalogBody
      : LOGO_PATH.test(c.req.path)
        ? logoBody
        : smallBody)(c, next),
  );
  // CSRF, first layer: a browser's cross-site write is refused before anything
  // runs. SameSite=Strict and the CSRF token are the other two.
  admin.use(async (c, next) => {
    if (!SAFE_METHOD.test(c.req.method) && isCrossSite(c)) {
      return apiErrorResponse(c, 403, "forbidden");
    }
    await next();
  });

  const signIn = (
    c: Context<AdminEnv>,
    event: Parameters<typeof recordAdminSignIn>[1]["event"],
    extra: { sessionRef?: string; failureCount?: number } = {},
  ) =>
    recordAdminSignIn(db, {
      at: new Date(clock()),
      event,
      ...signInRequestDetails(c, rateLimit.trustedProxyIpHeader),
      sessionRef: extra.sessionRef ?? null,
      failureCount: extra.failureCount ?? null,
    });

  // One blocked row per IP per lockout window, so a flood of refused logins cannot fill the log.
  const signInBlocked = async (c: Context<AdminEnv>, failureCount?: number) => {
    const key = `login-blocked:${rateLimitKey(clientIp(c, rateLimit.trustedProxyIpHeader))}`;
    const blocks = await countRateLimitHit(db, key, LOCKOUT.windowMs, clock());
    if (blocks.count === 1) {
      await signIn(c, "login-blocked", failureCount === undefined ? {} : { failureCount });
    }
  };

  let passwordChecks = 0;
  admin.post(
    "/login",
    // A login the per-minute limit refuses never reaches the handler: record it here.
    async (c, next) => {
      await next();
      if (c.res.status === 429 && c.get("signInRecorded") !== true) {
        await signInBlocked(c);
      }
    },
    limitRequestsPerIp(
      db,
      { ...rateLimit, requestsPerMinute: ADMIN_LOGINS_PER_MINUTE },
      "admin-login",
    ),
    // Before the failure count, so a login refused here does not lead to the lockout.
    async (c, next) => {
      // The whole body first (kept for the handler), so a slow sender cannot hold a place.
      await c.req.text().catch(() => "");
      if (passwordChecks >= MAX_PASSWORD_CHECKS) {
        // Busy, not blocked: the sign-in log keeps its one blocked row for the lockout.
        c.set("signInRecorded", true);
        c.header("Retry-After", "1");
        return apiErrorResponse(c, 429, "rate-limited");
      }
      passwordChecks++;
      try {
        await next();
      } finally {
        passwordChecks--;
      }
    },
    async (c) => {
      const lockoutKey = `login-failure:${rateLimitKey(clientIp(c, rateLimit.trustedProxyIpHeader))}`;
      // Every attempt counts as a failure at once, in one statement, so parallel
      // guesses cannot all pass the lockout; a correct password clears the count.
      const attempt = clock();
      const failures = await countRateLimitHit(db, lockoutKey, LOCKOUT.windowMs, attempt);
      if (failures.count > LOCKOUT.maxFailures) {
        const wait = Math.max(1, Math.ceil((failures.windowEndsAt - attempt) / 1000));
        c.header("Retry-After", String(wait));
        if (failures.count === LOCKOUT.maxFailures + 1) {
          requestLog(c).warn("Admin login locked out after repeated failures", {
            minutes: Math.round(LOCKOUT.windowMs / 60_000),
          });
        }
        await signInBlocked(c, failures.count - 1);
        c.set("signInRecorded", true);
        return apiErrorResponse(c, 429, "rate-limited");
      }
      // JSON only: a cross-site form cannot send it without a CORS preflight.
      const isJson = c.req.header("content-type")?.split(";")[0]?.trim() === "application/json";
      const body = adminLoginRequestSchema.safeParse(
        isJson ? await c.req.json().catch(() => null) : null,
      );
      if (!body.success) return apiErrorResponse(c, 400, "invalid-request");

      if (!(await checkAdminPassword(body.data.password, settings.passwordHash))) {
        // Never the password, the IP or the cookie.
        requestLog(c).warn("Admin login failed", { failures: failures.count });
        await signIn(c, "login-failure", { failureCount: failures.count });
        return apiErrorResponse(c, 401, "unauthorized");
      }
      await clearRateLimit(db, lockoutKey);

      const now = new Date(clock());
      await deleteEndedAdminSessions(db, now, ADMIN_SESSION_LIMITS);
      const previous = getCookie(c, cookieName);
      if (previous !== undefined && TOKEN.test(previous)) {
        await deleteAdminSession(db, sha256Hex(previous));
      }
      const sessionId = randomToken();
      const csrfToken = randomToken();
      const idHash = sha256Hex(sessionId);
      await saveAdminSession(db, { idHash, csrfToken, now });
      await signIn(c, "login-success", { sessionRef: sessionRefOf(idHash) });
      setCookie(c, cookieName, sessionId, {
        httpOnly: true,
        secure,
        sameSite: "Strict",
        path: "/",
        maxAge: ADMIN_SESSION_LIMITS.maxAgeMs / 1000,
      });
      requestLog(c).info("Admin signed in");
      return c.json(adminSessionResponseSchema.encode({ csrfToken }));
    },
  );

  // The Admin-only guard: every route registered after this needs the session.
  admin.use(async (c, next) => {
    const sessionId = getCookie(c, cookieName);
    const idHash =
      sessionId !== undefined && TOKEN.test(sessionId) ? sha256Hex(sessionId) : undefined;
    const session =
      idHash === undefined
        ? null
        : await useLiveAdminSession(db, idHash, new Date(clock()), ADMIN_SESSION_LIMITS);
    if (idHash !== undefined && session === "ended") {
      await signIn(c, "session-ended", { sessionRef: sessionRefOf(idHash) });
    }
    if (idHash === undefined || session === null || session === "ended") {
      if (sessionId !== undefined) deleteCookie(c, cookieName, { path: "/", secure });
      return apiErrorResponse(c, 401, "unauthorized");
    }
    if (
      !SAFE_METHOD.test(c.req.method) &&
      !sameSecret(c.req.header(ADMIN_CSRF_HEADER), session.csrfToken)
    ) {
      return apiErrorResponse(c, 403, "forbidden");
    }
    c.set("adminSession", { idHash, csrfToken: session.csrfToken });
    await next();
  });

  admin.get("/session", (c) =>
    c.json(adminSessionResponseSchema.encode({ csrfToken: c.get("adminSession").csrfToken })),
  );

  admin.post("/logout", async (c) => {
    const { idHash } = c.get("adminSession");
    await deleteAdminSession(db, idHash);
    await signIn(c, "logout", { sessionRef: sessionRefOf(idHash) });
    deleteCookie(c, cookieName, { path: "/", secure });
    requestLog(c).info("Admin signed out");
    return c.body(null, 204);
  });

  addAdminReviewRoutes(admin, db, settings.syncs, clock);
  addAdminThreatRoutes(admin, db, clock);
  addAdminCatalogRoutes(admin, db, clock);
  addAdminSignInRoutes(admin, db);
  addAdminSiteRoutes(admin, db, site, clock);

  // Unknown Admin paths are a 404 for the signed-in Admin, a 401 for anyone else.
  admin.all("*", (c) => apiErrorResponse(c, 404, "not-found"));

  return admin;
}

/**
 * True for a browser request from another site. `Sec-Fetch-Site`, when sent,
 * decides alone: a proxy may rewrite Host, so Origin is compared with Host
 * only for older browsers that do not send it. Clients that send neither
 * (curl, scripts) pass here and still need the session's CSRF token.
 */
function isCrossSite(c: Context): boolean {
  const site = c.req.header("sec-fetch-site");
  if (site !== undefined) return site !== "same-origin";
  const origin = c.req.header("origin");
  if (origin === undefined) return false;
  try {
    return new URL(origin).host !== (c.req.header("host") ?? new URL(c.req.url).host);
  } catch {
    return true; // "null" and other opaque origins
  }
}

function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Constant-time equality, hashing first so different lengths take the same time. */
function sameSecret(given: string | undefined, expected: string): boolean {
  if (given === undefined) return false;
  return timingSafeEqual(
    createHash("sha256").update(given).digest(),
    createHash("sha256").update(expected).digest(),
  );
}
