import { blocksCommercialUse, DAY_MS, type Env, SITE_DOMAIN, type Source } from "@sti/core";
import { sourceKeysFromEnv } from "./source-keys-from-env.ts";

/**
 * What still stops the public launch in these settings and Sources
 * (`docs/launch-checklist.md`): the hosted database, the public
 * https address and the domain the privacy contact uses, the indexing switch, the Admin login, and every Source that
 * will run whose terms still need review or do not allow commercial use
 * (the site is treated as possibly commercial, and unknown is not
 * permission). Names settings and Source IDs only, never a value.
 */
export function findLaunchProblems(
  env: Env,
  sources: readonly Source[],
  siteDomain = SITE_DOMAIN,
): string[] {
  const problems: string[] = [];
  if (env.NODE_ENV !== "production") problems.push("NODE_ENV: set it to production");
  if (env.DATABASE_URL === undefined) {
    problems.push("DATABASE_URL: not set, so the site would use PGlite, not the hosted Postgres");
  }
  if (env.SITE_URL === undefined || !env.SITE_URL.startsWith("https://")) {
    problems.push("SITE_URL: set it to the site's public https address");
  }
  const host = env.SITE_URL === undefined ? "" : (URL.parse(env.SITE_URL)?.hostname ?? "");
  // The privacy contact must be on the site's own domain, never a personal address.
  const contactDomain = env.PRIVACY_CONTACT_EMAIL?.split("@")[1]?.toLowerCase() ?? siteDomain;
  if (host !== contactDomain && !host.endsWith(`.${contactDomain}`)) {
    problems.push(
      env.PRIVACY_CONTACT_EMAIL === undefined
        ? "SITE_DOMAIN: set it to the site's domain in packages/core/src/site/site-contact.ts, or set PRIVACY_CONTACT_EMAIL"
        : "PRIVACY_CONTACT_EMAIL: use an address on the site's domain",
    );
  }
  if (!env.SITE_INDEXING) problems.push("SITE_INDEXING: set it to on at launch");
  if (env.ADMIN_PASSWORD_HASH === undefined) {
    problems.push("ADMIN_PASSWORD_HASH: not set (bun run admin:hash-password)");
  }
  if (!env.ADMIN_COOKIE_SECURE) problems.push("ADMIN_COOKIE_SECURE: keep it true over https");

  const keys = sourceKeysFromEnv(env);
  for (const source of sources) {
    // A Source missing its required key never runs, so its terms do not block.
    if (source.key === "required" && !keys.has(source.id)) continue;
    if (source.terms.review === "needs-review") {
      problems.push(`Source ${source.id}: terms need review`);
    } else if (blocksCommercialUse(source.terms) || source.terms.commercial === "unknown") {
      problems.push(`Source ${source.id}: terms do not allow commercial use`);
    }
  }
  return problems;
}

/** A restore test is due every quarter. */
export const RESTORE_TEST_EVERY_DAYS = 90;

/** A reminder when no restore test passed in the last 90 days, else undefined. */
export function restoreTestReminder(lastPassedAt: Date | null, now: Date): string | undefined {
  const run = "run `bun run db:test-restore` (docs/operations.md)";
  if (lastPassedAt === null) return `No restore test recorded: ${run}`;
  const days = Math.floor((now.getTime() - lastPassedAt.getTime()) / DAY_MS);
  if (days <= RESTORE_TEST_EVERY_DAYS) return undefined;
  return `The last restore test passed ${days} days ago, over ${RESTORE_TEST_EVERY_DAYS}: ${run}`;
}
