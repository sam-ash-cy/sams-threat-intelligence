import {
  type AttackRecord,
  attackRecordSchema,
  MISP_GALAXY_CLUSTERS,
  MISP_GALAXY_SOURCE_ID,
  MITRE_ATTACK_SOURCE_ID,
  type MispClusterRecord,
  mispClusterRecordSchema,
  type ThreatProfileKind,
} from "@sti/core";
import { and, eq, inArray, notExists, notInArray, or, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import {
  sourceRecords,
  threatProfileAliases,
  threatProfileLinks,
  threatProfiles,
  threatRelations,
} from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";

const ROWS_PER_INSERT = 500;
/** An arbitrary constant naming the threat profile rebuild lock: "STIT" in ASCII. */
export const THREAT_REBUILD_LOCK_KEY = 0x53544954;
const THREAT_SOURCES = [MITRE_ATTACK_SOURCE_ID, MISP_GALAXY_SOURCE_ID];

export interface RebuiltThreatProfiles {
  readonly profiles: number;
  readonly relations: number;
  /** Stored records that no longer read: left out of this rebuild. */
  readonly unreadable: number;
}

interface ProfileRow {
  readonly key: string;
  readonly sourceId: string;
  readonly externalId: string;
  readonly kind: ThreatProfileKind;
  readonly name: string;
  readonly description: string;
  readonly sourceModifiedAt: Date | null;
  readonly aliases: readonly string[];
}
interface RelationRow {
  readonly from: string;
  readonly to: string;
  readonly type: string;
  readonly sourceId: string;
}

const keyOf = (sourceId: string, externalId: string) => `${sourceId} ${externalId}`;

/**
 * Rebuilds every threat profile, alias and `reported` relation of ATT&CK and
 * the MISP galaxy from their stored Source Records, in one
 * transaction. Both together, because a MISP value links to ATT&CK profiles:
 * a fresh ATT&CK Sync keeps MISP's links, and the other way round. Profiles
 * keep their IDs; one no record names any more is deleted with its relations,
 * unless the Admin assessed a relation of it or confirmed a link to it: deleting
 * it would delete that work too. One whose record no longer reads also stays.
 * Records upstream removed are already gone: the runner deletes them after a
 * whole read (`deleteUnseenSourceRecords`). Rebuilds take a lock, so two never overlap.
 *
 * A MISP value links to an ATT&CK profile only when it cites it: an
 * attack.mitre.org link in its refs (`cites`) or the ATT&CK object's UUID in
 * its `related` (MISP's own relation type). Never by name.
 */
export async function rebuildThreatProfiles(db: Database): Promise<RebuiltThreatProfiles> {
  return db.transaction(async (tx) => {
    // One rebuild at a time, in this process or another: a second would delete what the first just wrote.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${THREAT_REBUILD_LOCK_KEY})`);
    const records = await tx
      .select({
        sourceId: sourceRecords.sourceId,
        externalId: sourceRecords.externalId,
        payload: sourceRecords.payload,
        modifiedAt: sourceRecords.modifiedAt,
      })
      .from(sourceRecords)
      .where(inArray(sourceRecords.sourceId, THREAT_SOURCES));

    const unreadable: string[] = [];
    const profiles = new Map<string, ProfileRow>();
    // ATT&CK relations name STIX IDs; MISP names UUIDs, of its own values or of ATT&CK objects.
    const attackKeyByStixId = new Map<string, string>();
    const attackKeyByUuid = new Map<string, string>();
    const attackRelations: Extract<AttackRecord, { record: "relation" }>[] = [];
    const mispValues: { key: string; record: MispClusterRecord }[] = [];

    for (const r of records) {
      const key = keyOf(r.sourceId, r.externalId);
      if (r.sourceId === MITRE_ATTACK_SOURCE_ID) {
        const parsed = attackRecordSchema.safeParse(r.payload);
        if (!parsed.success) {
          unreadable.push(r.externalId);
          continue;
        }
        const record = parsed.data;
        if (record.retired) continue;
        if (record.record === "relation") {
          attackRelations.push(record);
          continue;
        }
        attackKeyByStixId.set(record.stixId, key);
        attackKeyByUuid.set(record.stixId.split("--")[1] as string, key);
        profiles.set(key, {
          key,
          sourceId: r.sourceId,
          externalId: r.externalId,
          kind: record.kind,
          name: record.name,
          description: record.description,
          sourceModifiedAt: r.modifiedAt,
          aliases: record.aliases,
        });
      } else {
        const parsed = mispClusterRecordSchema.safeParse(r.payload);
        if (!parsed.success) {
          unreadable.push(r.externalId);
          continue;
        }
        const record = parsed.data;
        mispValues.push({ key, record });
        profiles.set(key, {
          key,
          sourceId: r.sourceId,
          externalId: r.externalId,
          kind: MISP_GALAXY_CLUSTERS[record.cluster].kind,
          name: record.name,
          description: record.description,
          sourceModifiedAt: r.modifiedAt,
          aliases: record.aliases,
        });
      }
    }

    const relations = new Map<string, RelationRow>();
    const addRelation = (relation: RelationRow) => {
      if (relation.from === relation.to) return;
      relations.set(`${relation.from}|${relation.to}|${relation.type}`, relation);
    };
    for (const r of attackRelations) {
      const from = attackKeyByStixId.get(r.from);
      const to = attackKeyByStixId.get(r.to);
      // A relation to a retired or unknown object is left out.
      if (from && to) addRelation({ from, to, type: r.type, sourceId: MITRE_ATTACK_SOURCE_ID });
    }
    const attackKeyById = (id: string) => {
      const key = keyOf(MITRE_ATTACK_SOURCE_ID, id);
      return profiles.has(key) ? key : undefined;
    };
    for (const { key, record } of mispValues) {
      const linked = new Set<string>();
      for (const related of record.related) {
        const to =
          (profiles.has(keyOf(MISP_GALAXY_SOURCE_ID, related.uuid))
            ? keyOf(MISP_GALAXY_SOURCE_ID, related.uuid)
            : undefined) ?? attackKeyByUuid.get(related.uuid);
        if (to === undefined) continue;
        linked.add(to);
        addRelation({ from: key, to, type: related.type, sourceId: MISP_GALAXY_SOURCE_ID });
      }
      for (const attackId of record.attackIds) {
        const to = attackKeyById(attackId);
        if (to !== undefined && !linked.has(to)) {
          addRelation({ from: key, to, type: "cites", sourceId: MISP_GALAXY_SOURCE_ID });
        }
      }
    }

    const idByKey = new Map<string, number>();
    for (const batch of splitIntoBatches([...profiles.values()], ROWS_PER_INSERT)) {
      const saved = await tx
        .insert(threatProfiles)
        .values(batch.map(({ key: _key, aliases: _aliases, ...row }) => row))
        .onConflictDoUpdate({
          target: [threatProfiles.sourceId, threatProfiles.externalId],
          set: {
            kind: sql`excluded.kind`,
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            sourceModifiedAt: sql`excluded.source_modified_at`,
          },
        })
        .returning({
          id: threatProfiles.id,
          sourceId: threatProfiles.sourceId,
          externalId: threatProfiles.externalId,
        });
      for (const s of saved) idByKey.set(keyOf(s.sourceId, s.externalId), s.id);
    }
    const kept = [...idByKey.values()];
    const ofThreatSources = inArray(threatProfiles.sourceId, THREAT_SOURCES);
    await tx.delete(threatProfiles).where(
      and(
        ofThreatSources,
        kept.length === 0 ? undefined : notInArray(threatProfiles.id, kept),
        unreadable.length === 0 ? undefined : notInArray(threatProfiles.externalId, unreadable),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(threatRelations)
            .where(
              and(
                eq(threatRelations.claim, "assessed"),
                or(
                  eq(threatRelations.fromId, threatProfiles.id),
                  eq(threatRelations.toId, threatProfiles.id),
                ),
              ),
            ),
        ),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(threatProfileLinks)
            .where(
              and(
                eq(threatProfileLinks.profileId, threatProfiles.id),
                eq(threatProfileLinks.decision, "confirmed"),
              ),
            ),
        ),
      ),
    );

    if (kept.length > 0) {
      await tx.delete(threatProfileAliases).where(inArray(threatProfileAliases.profileId, kept));
    }
    const aliasRows = [...profiles.values()].flatMap((p) =>
      p.aliases.map((alias) => ({ profileId: idByKey.get(p.key) as number, alias })),
    );
    for (const batch of splitIntoBatches(aliasRows, ROWS_PER_INSERT)) {
      await tx.insert(threatProfileAliases).values(batch).onConflictDoNothing();
    }

    await tx
      .delete(threatRelations)
      .where(
        and(
          eq(threatRelations.claim, "reported"),
          inArray(threatRelations.sourceId, THREAT_SOURCES),
        ),
      );
    const relationRows = [...relations.values()].map((r) => ({
      fromId: idByKey.get(r.from) as number,
      toId: idByKey.get(r.to) as number,
      type: r.type,
      sourceId: r.sourceId,
      claim: "reported" as const,
    }));
    for (const batch of splitIntoBatches(relationRows, ROWS_PER_INSERT)) {
      await tx.insert(threatRelations).values(batch).onConflictDoNothing();
    }

    return { profiles: profiles.size, relations: relations.size, unreadable: unreadable.length };
  });
}
