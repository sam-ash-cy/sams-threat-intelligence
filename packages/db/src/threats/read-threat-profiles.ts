import {
  attackPageUrl,
  MITRE_ATTACK_SOURCE_ID,
  type ThreatProfileLink,
  type ThreatProfileListQuery,
  type ThreatProfilePageResponse,
} from "@sti/core";
import { aliasedTable, and, asc, countDistinct, eq, or } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import {
  advisories,
  threatProfileAliases,
  threatProfileLinks,
  threatProfiles,
  threatRelations,
} from "../schema.ts";
import { readConfirmedThreatLinks } from "./threat-profile-links-store.ts";

const linkColumns = {
  kind: threatProfiles.kind,
  sourceId: threatProfiles.sourceId,
  externalId: threatProfiles.externalId,
  name: threatProfiles.name,
};

/** Threat profiles by name, of one kind or all. */
export async function readThreatProfileList(
  db: Database,
  query: ThreatProfileListQuery,
): Promise<{ items: (ThreatProfileLink & { aliases: string[]; advisoryCount: number })[] }> {
  const ofKind = query.kind === undefined ? undefined : eq(threatProfiles.kind, query.kind);
  const [rows, aliasRows, countRows] = await Promise.all([
    db
      .select({ ...linkColumns, id: threatProfiles.id })
      .from(threatProfiles)
      .where(ofKind)
      .orderBy(asc(threatProfiles.name), asc(threatProfiles.id)),
    db
      .select({ profileId: threatProfileAliases.profileId, alias: threatProfileAliases.alias })
      .from(threatProfileAliases)
      .innerJoin(threatProfiles, eq(threatProfiles.id, threatProfileAliases.profileId))
      .where(ofKind)
      .orderBy(asc(threatProfileAliases.alias)),
    db
      // Joined like the profile page, so both count only Advisories that exist.
      .select({
        profileId: threatProfileLinks.profileId,
        advisories: countDistinct(advisories.displayId),
      })
      .from(threatProfileLinks)
      .innerJoin(advisories, eq(advisories.displayId, threatProfileLinks.advisoryDisplayId))
      .where(eq(threatProfileLinks.decision, "confirmed"))
      .groupBy(threatProfileLinks.profileId),
  ]);
  const advisoriesOf = new Map(countRows.map((r) => [r.profileId, r.advisories]));
  const aliasesOf = new Map<number, string[]>();
  for (const { profileId, alias } of aliasRows) {
    const list = aliasesOf.get(profileId);
    if (list === undefined) aliasesOf.set(profileId, [alias]);
    else list.push(alias);
  }
  return {
    items: rows.map(({ id, ...link }) => ({
      ...link,
      aliases: aliasesOf.get(id) ?? [],
      advisoryCount: advisoriesOf.get(id) ?? 0,
    })),
  };
}

/**
 * One threat profile with its aliases, every relation either way, and the
 * Advisories and Bulletins the Admin confirmed mention it, or null.
 * Attribution is added by the caller, from our own Source definitions.
 */
export async function readThreatProfilePage(
  db: Database,
  sourceId: string,
  externalId: string,
): Promise<Omit<ThreatProfilePageResponse, "attribution"> | null> {
  const [profile] = await db
    .select({
      ...linkColumns,
      id: threatProfiles.id,
      description: threatProfiles.description,
      sourceModifiedAt: threatProfiles.sourceModifiedAt,
    })
    .from(threatProfiles)
    .where(and(eq(threatProfiles.sourceId, sourceId), eq(threatProfiles.externalId, externalId)));
  if (profile === undefined) return null;

  const aliases = await db
    .select({ alias: threatProfileAliases.alias })
    .from(threatProfileAliases)
    .where(eq(threatProfileAliases.profileId, profile.id))
    .orderBy(asc(threatProfileAliases.alias));

  const other = aliasedTable(threatProfiles, "other");
  const rows = await db
    .select({
      fromId: threatRelations.fromId,
      type: threatRelations.type,
      claim: threatRelations.claim,
      sourceId: threatRelations.sourceId,
      reason: threatRelations.reason,
      profile: {
        kind: other.kind,
        sourceId: other.sourceId,
        externalId: other.externalId,
        name: other.name,
      },
    })
    .from(threatRelations)
    .innerJoin(
      other,
      or(
        and(eq(threatRelations.fromId, profile.id), eq(other.id, threatRelations.toId)),
        and(eq(threatRelations.toId, profile.id), eq(other.id, threatRelations.fromId)),
      ),
    )
    .orderBy(asc(threatRelations.type), asc(other.kind), asc(other.name));

  const { id, ...shown } = profile;
  return {
    ...shown,
    url:
      profile.sourceId === MITRE_ATTACK_SOURCE_ID
        ? attackPageUrl(profile.kind, profile.externalId)
        : null,
    aliases: aliases.map((a) => a.alias),
    relations: rows.map(({ fromId, ...r }) => ({
      ...r,
      direction: fromId === id ? ("out" as const) : ("in" as const),
    })),
    ...(await readConfirmedThreatLinks(db, id)),
  };
}
