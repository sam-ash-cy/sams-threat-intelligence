import {
  type MatchDecision,
  MITRE_ATTACK_SOURCE_ID,
  type ThreatLinkTarget,
  type ThreatProfileLink,
  type ThreatProfileRef,
} from "@sti/core";
import { and, asc, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { recordAdminAudit } from "../admin/admin-audit-store.ts";
import type { Database } from "../open-db.ts";
import { advisories, aliases, bulletins, threatProfileLinks, threatProfiles } from "../schema.ts";
import { threatProfileIdOf } from "./assessed-threat-relations-store.ts";

/**
 * Links from threat profiles to Advisories and Bulletins, only
 * where the Advisory or Bulletin mentions the profile's ATT&CK ID (`G0007`,
 * `T1059.001`), and only once the Admin confirmed it in the review queue.
 * Never by name. A decision is kept in `threat_profile_links`.
 */

/** ATT&CK group, software, campaign and technique IDs, as words. */
const ATTACK_ID_IN_TEXT = /\b[GSCT]\d{4}(?:\.\d{3})?\b/g;
const ATTACK_ID_IN_SQL = "\\m[GSCT][0-9]{4}\\M";
// shortcut: reads only the newest Advisories and Bulletins on each queue read; keep candidates in a table filled after each Sync if this grows slow.
const RECENT_ROWS_SCANNED = 5000;
const MAX_CANDIDATES = 200;

export interface ThreatLinkCandidate {
  readonly profile: ThreatProfileLink;
  readonly target: ThreatLinkTarget;
  readonly title: string;
  readonly publishedAt: Date | null;
}

/**
 * The newest decision on each profile and Advisory. A decision keeps the display
 * ID the Advisory had that day, so it is also found by Alias: a rebuild can give
 * a GHSA-only Advisory its CVE as display ID.
 */
export function advisoryLinkDecisions(db: Database) {
  return db
    .selectDistinctOn([threatProfileLinks.profileId, advisories.id], {
      profileId: threatProfileLinks.profileId,
      advisoryId: advisories.id,
      decision: threatProfileLinks.decision,
    })
    .from(threatProfileLinks)
    .leftJoin(aliases, eq(aliases.alias, threatProfileLinks.advisoryDisplayId))
    .innerJoin(
      advisories,
      or(
        eq(advisories.displayId, threatProfileLinks.advisoryDisplayId),
        eq(advisories.id, aliases.advisoryId),
      ),
    )
    .orderBy(
      asc(threatProfileLinks.profileId),
      asc(advisories.id),
      desc(threatProfileLinks.decidedAt),
      desc(threatProfileLinks.id),
    )
    .as("advisory_link_decisions");
}

/** Mentions of ATT&CK profiles waiting for a decision, newest first. */
export async function readThreatLinkCandidates(db: Database): Promise<ThreatLinkCandidate[]> {
  const recentAdvisories = db
    .select({
      id: advisories.id,
      displayId: advisories.displayId,
      title: advisories.title,
      text: sql<string>`${advisories.title} || ' ' || ${advisories.description}`.as("text"),
      publishedAt: advisories.publishedAt,
    })
    .from(advisories)
    .orderBy(sql`${advisories.publishedAt} DESC NULLS LAST`, desc(advisories.id))
    .limit(RECENT_ROWS_SCANNED)
    .as("recent_advisories");
  const recentBulletins = db
    .select({
      id: bulletins.id,
      title: bulletins.title,
      text: sql<string>`${bulletins.title} || ' ' || ${bulletins.summary}`.as("text"),
      publishedAt: bulletins.publishedAt,
    })
    .from(bulletins)
    .orderBy(sql`${bulletins.publishedAt} DESC NULLS LAST`, desc(bulletins.id))
    .limit(RECENT_ROWS_SCANNED)
    .as("recent_bulletins");
  const advisoryRows = await db
    .select()
    .from(recentAdvisories)
    .where(sql`${recentAdvisories.text} ~ ${ATTACK_ID_IN_SQL}`);
  const bulletinRows = await db
    .select()
    .from(recentBulletins)
    .where(sql`${recentBulletins.text} ~ ${ATTACK_ID_IN_SQL}`);

  const mentions = [
    ...advisoryRows.map((a) => ({
      target: { kind: "advisory" as const, displayId: a.displayId },
      ...a,
    })),
    ...bulletinRows.map((b) => ({ target: { kind: "bulletin" as const, id: b.id }, ...b })),
  ].map((m) => ({ ...m, ids: new Set(m.text.match(ATTACK_ID_IN_TEXT)) }));
  const ids = [...new Set(mentions.flatMap((m) => [...m.ids]))];
  if (ids.length === 0) return [];

  const profiles = await db
    .select({
      id: threatProfiles.id,
      kind: threatProfiles.kind,
      sourceId: threatProfiles.sourceId,
      externalId: threatProfiles.externalId,
      name: threatProfiles.name,
    })
    .from(threatProfiles)
    .where(
      and(
        eq(threatProfiles.sourceId, MITRE_ATTACK_SOURCE_ID),
        inArray(threatProfiles.externalId, ids),
      ),
    );
  if (profiles.length === 0) return [];
  const profileIds = profiles.map((p) => p.id);
  const advisoryDecisions = advisoryLinkDecisions(db);
  const decidedAdvisories = await db
    .select({ profileId: advisoryDecisions.profileId, id: advisoryDecisions.advisoryId })
    .from(advisoryDecisions)
    .where(inArray(advisoryDecisions.profileId, profileIds));
  const decidedBulletins = await db
    .select({ profileId: threatProfileLinks.profileId, id: threatProfileLinks.bulletinId })
    .from(threatProfileLinks)
    .where(
      and(
        inArray(threatProfileLinks.profileId, profileIds),
        isNotNull(threatProfileLinks.bulletinId),
      ),
    );
  const decided = new Set([
    ...decidedAdvisories.map((d) => `${d.profileId} advisory ${d.id}`),
    ...decidedBulletins.map((d) => `${d.profileId} bulletin ${d.id}`),
  ]);

  const candidates = mentions.flatMap((m) =>
    profiles
      .filter((p) => m.ids.has(p.externalId) && !decided.has(`${p.id} ${m.target.kind} ${m.id}`))
      .map(({ id: _id, ...profile }) => ({
        profile,
        target: m.target,
        title: m.title,
        publishedAt: m.publishedAt,
      })),
  );
  return candidates
    .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, MAX_CANDIDATES);
}

/**
 * Confirms or rejects one link, with its audit entry. Returns false, changing
 * nothing, when the profile, Advisory or Bulletin does not exist, or the
 * Advisory or Bulletin does not mention the profile's ATT&CK ID.
 */
export async function decideThreatLink(
  db: Database,
  input: {
    readonly profile: ThreatProfileRef;
    readonly target: ThreatLinkTarget;
    readonly decision: MatchDecision;
    readonly now: Date;
  },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const profileId = await threatProfileIdOf(tx, input.profile);
    if (profileId === null || input.profile.sourceId !== MITRE_ATTACK_SOURCE_ID) return false;
    const { target } = input;
    const [row] =
      target.kind === "advisory"
        ? await tx
            .select({ text: sql<string>`${advisories.title} || ' ' || ${advisories.description}` })
            .from(advisories)
            .where(eq(advisories.displayId, target.displayId))
        : await tx
            .select({ text: sql<string>`${bulletins.title} || ' ' || ${bulletins.summary}` })
            .from(bulletins)
            .where(eq(bulletins.id, target.id));
    if (row === undefined || !row.text.match(ATTACK_ID_IN_TEXT)?.includes(input.profile.externalId))
      return false;

    const values = {
      profileId,
      advisoryDisplayId: target.kind === "advisory" ? target.displayId : null,
      bulletinId: target.kind === "bulletin" ? target.id : null,
      decision: input.decision,
      decidedAt: input.now,
    };
    const set = { decision: input.decision, decidedAt: input.now };
    if (target.kind === "advisory") {
      await tx
        .insert(threatProfileLinks)
        .values(values)
        .onConflictDoUpdate({
          target: [threatProfileLinks.profileId, threatProfileLinks.advisoryDisplayId],
          set,
        });
    } else {
      await tx
        .insert(threatProfileLinks)
        .values(values)
        .onConflictDoUpdate({
          target: [threatProfileLinks.profileId, threatProfileLinks.bulletinId],
          set,
        });
    }
    await recordAdminAudit(tx, {
      at: input.now,
      action: "threat-link.decide",
      target: `${input.profile.sourceId}/${input.profile.externalId} ${
        target.kind === "advisory" ? target.displayId : `bulletin ${target.id}`
      }`,
      before: null,
      after: { decision: input.decision },
    });
    return true;
  });
}

/** A profile's confirmed Advisories and Bulletins, newest first. */
export async function readConfirmedThreatLinks(db: Database, profileId: number) {
  const decisions = advisoryLinkDecisions(db);
  const linkedAdvisories = await db
    .select({ displayId: advisories.displayId, title: advisories.title })
    .from(decisions)
    .innerJoin(advisories, eq(advisories.id, decisions.advisoryId))
    .where(and(eq(decisions.profileId, profileId), eq(decisions.decision, "confirmed")))
    .orderBy(sql`${advisories.publishedAt} DESC NULLS LAST`, advisories.displayId);
  const linkedBulletins = await db
    .select({
      title: bulletins.title,
      url: bulletins.url,
      sourceId: bulletins.sourceId,
      publishedAt: bulletins.publishedAt,
    })
    .from(threatProfileLinks)
    .innerJoin(bulletins, eq(bulletins.id, threatProfileLinks.bulletinId))
    .where(
      and(
        eq(threatProfileLinks.profileId, profileId),
        eq(threatProfileLinks.decision, "confirmed"),
      ),
    )
    .orderBy(sql`${bulletins.publishedAt} DESC NULLS LAST`, desc(bulletins.id));
  return { advisories: linkedAdvisories, bulletins: linkedBulletins };
}
