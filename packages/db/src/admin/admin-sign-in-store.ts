import type { AdminSignInEvent } from "@sti/core";
import { daysBefore } from "@sti/core";
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { escapeLike } from "../catalog/search-everything.ts";
import type { Database } from "../open-db.ts";
import { adminSignIn } from "../schema.ts";

/**
 * The Admin sign-in log: every sign-in attempt, sign-out and ended
 * session, with the client's IP and browser details. Personal data, so it is
 * kept only `ADMIN_SIGN_IN_KEEP_DAYS`. Never the attempted password (nor its
 * length or a hash), a cookie, the CSRF token or the raw session ID.
 */

/** How long a sign-in row is kept: long enough to spot a slow guessing attack. */
export const ADMIN_SIGN_IN_KEEP_DAYS = 180;
/** A successful sign-in from an IP not seen succeeding this many days before is a "new IP". */
export const ADMIN_SIGN_IN_NEW_IP_DAYS = 30;

export interface AdminSignInRow {
  readonly at: Date;
  readonly event: AdminSignInEvent;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly acceptLanguage: string | null;
  readonly country: string | null;
  readonly cfRay: string | null;
  readonly method: string | null;
  readonly path: string | null;
  readonly sessionRef: string | null;
  readonly failureCount: number | null;
}

/** The part of a session ID hash the log keeps: enough to link rows, never the whole hash. */
export const sessionRefOf = (idHash: string) => idHash.slice(0, 12);

export async function recordAdminSignIn(db: Database, row: AdminSignInRow): Promise<void> {
  await db.insert(adminSignIn).values(row);
}

/** Deletes rows older than `ADMIN_SIGN_IN_KEEP_DAYS`. */
export async function deleteOldAdminSignIns(db: Database, now: Date): Promise<void> {
  await db.delete(adminSignIn).where(lt(adminSignIn.at, daysBefore(now, ADMIN_SIGN_IN_KEEP_DAYS)));
}

export interface AdminSignInQuery {
  readonly limit: number;
  readonly offset?: number | undefined;
  readonly event?: AdminSignInEvent | undefined;
  /** Text the IP contains. */
  readonly ip?: string | undefined;
  /** A two-letter country code, any case. */
  readonly country?: string | undefined;
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
}

/** One page of the log, newest first, each success flagged when its IP is new. */
export async function readAdminSignIns(
  db: Database,
  query: AdminSignInQuery,
): Promise<{ items: (AdminSignInRow & { id: number; newIp: boolean })[]; total: number }> {
  const where = and(
    query.event === undefined ? undefined : eq(adminSignIn.event, query.event),
    query.ip === undefined ? undefined : ilike(adminSignIn.ip, `%${escapeLike(query.ip)}%`),
    query.country === undefined ? undefined : eq(adminSignIn.country, query.country.toUpperCase()),
    query.from === undefined ? undefined : gte(adminSignIn.at, query.from),
    query.to === undefined ? undefined : lt(adminSignIn.at, query.to),
  );
  const earlier = alias(adminSignIn, "earlier");
  const seenBefore = db
    .select({ one: sql`1` })
    .from(earlier)
    .where(
      and(
        eq(earlier.event, "login-success"),
        eq(earlier.ip, adminSignIn.ip),
        lt(earlier.at, adminSignIn.at),
        gte(
          earlier.at,
          sql`${adminSignIn.at} - make_interval(days => ${ADMIN_SIGN_IN_NEW_IP_DAYS})`,
        ),
      ),
    );
  const [rows, [counted]] = await Promise.all([
    db
      .select({
        id: adminSignIn.id,
        at: adminSignIn.at,
        event: adminSignIn.event,
        ip: adminSignIn.ip,
        userAgent: adminSignIn.userAgent,
        acceptLanguage: adminSignIn.acceptLanguage,
        country: adminSignIn.country,
        cfRay: adminSignIn.cfRay,
        method: adminSignIn.method,
        path: adminSignIn.path,
        sessionRef: adminSignIn.sessionRef,
        failureCount: adminSignIn.failureCount,
        newIp: sql<boolean>`(${adminSignIn.event} = 'login-success' and not exists (${seenBefore}))`,
      })
      .from(adminSignIn)
      .where(where)
      .orderBy(desc(adminSignIn.at), desc(adminSignIn.id))
      .limit(query.limit)
      .offset(query.offset ?? 0),
    db.select({ n: count() }).from(adminSignIn).where(where),
  ]);
  return {
    items: rows.map((r) => ({ ...r, event: r.event as AdminSignInEvent, newIp: Boolean(r.newIp) })),
    total: counted?.n ?? 0,
  };
}

/**
 * For the banner after sign-in: the sign-in before the current session's, and how many
 * attempts failed or were blocked since then (since ever, when there was none).
 */
export async function readAdminSignInSummary(
  db: Database,
  currentSessionRef: string,
): Promise<{
  last: { at: Date; ip: string | null; country: string | null } | null;
  failedSince: number;
}> {
  const [last] = await db
    .select({ at: adminSignIn.at, ip: adminSignIn.ip, country: adminSignIn.country })
    .from(adminSignIn)
    .where(
      and(
        eq(adminSignIn.event, "login-success"),
        or(isNull(adminSignIn.sessionRef), ne(adminSignIn.sessionRef, currentSessionRef)),
      ),
    )
    .orderBy(desc(adminSignIn.at), desc(adminSignIn.id))
    .limit(1);
  const [failed] = await db
    .select({ n: count() })
    .from(adminSignIn)
    .where(
      and(
        inArray(adminSignIn.event, ["login-failure", "login-blocked"]),
        last === undefined ? undefined : gt(adminSignIn.at, last.at),
      ),
    );
  return { last: last ?? null, failedSince: failed?.n ?? 0 };
}
