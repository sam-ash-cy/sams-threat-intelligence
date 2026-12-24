import {
  type AdvisoryDraftReader,
  type AdvisoryPageResponse,
  type AdvisoryReference,
  type AdvisorySourceRecordsResponse,
  type AliasKind,
  type CvssVersion,
  checkAdvisoryDraft,
  describeIdentifier,
  fitAdvisoryDraftToLimits,
  type Identifier,
  mergeReferences,
  parseAlias,
  type SourceAttribution,
} from "@sti/core";
import { arrayOverlaps, asc, desc, eq, or } from "drizzle-orm";
import { readZeroDayLabel } from "../admin/zero-day-labels-store.ts";
import type { Database } from "../open-db.ts";
import {
  advisories,
  advisoryProducts,
  advisorySsvc,
  advisoryWeaknesses,
  aliases,
  capecEntries,
  cweEntries,
  epssScores,
  identifiers,
  products,
  sourceRecords,
} from "../schema.ts";

/**
 * The Advisory page (ADR-0016, ADR-0029), by display ID or any Alias. Only
 * the chosen score is stored on an Advisory (ADR-0026), so every Source's
 * scores and references are read again from its linked records by the same
 * readers the rebuild uses. A record its reader cannot read is left out of
 * those two lists; nothing from it is logged (ADR-0022).
 */
export async function readAdvisoryPage(
  db: Database,
  idOrAlias: string,
  sources: {
    readonly readers: readonly AdvisoryDraftReader[];
    readonly attributionFor: (sourceId: string) => SourceAttribution | undefined;
  },
): Promise<AdvisoryPageResponse | null> {
  const advisory = await findAdvisory(db, idOrAlias);
  if (advisory === null) return null;

  const [aliasRows, productRows, recordRows, epssRows, weaknessRows, ssvcRows] = await Promise.all([
    db
      .select({ id: aliases.alias, kind: aliases.kind })
      .from(aliases)
      .where(eq(aliases.advisoryId, advisory.id))
      .orderBy(asc(aliases.alias)),
    db
      .select({
        slug: products.slug,
        name: products.name,
        tier: advisoryProducts.tier,
        kind: identifiers.kind,
        data: identifiers.data,
      })
      .from(advisoryProducts)
      .innerJoin(products, eq(products.id, advisoryProducts.productId))
      .leftJoin(identifiers, eq(identifiers.id, advisoryProducts.identifierId))
      .where(eq(advisoryProducts.advisoryId, advisory.id))
      .orderBy(asc(advisoryProducts.tier), asc(products.name)),
    readLinkedRecords(db, advisory.id),
    // An Advisory has one CVE; if it ever has more, the highest score is shown.
    db
      .select({ score: epssScores })
      .from(aliases)
      .innerJoin(epssScores, eq(epssScores.cveId, aliases.alias))
      .where(eq(aliases.advisoryId, advisory.id))
      .orderBy(desc(epssScores.score))
      .limit(1),
    db
      .select({
        cweId: advisoryWeaknesses.cweId,
        sources: advisoryWeaknesses.sources,
        fromCisaAdp: advisoryWeaknesses.fromCisaAdp,
        name: cweEntries.name,
      })
      .from(advisoryWeaknesses)
      .leftJoin(cweEntries, eq(cweEntries.id, advisoryWeaknesses.cweId))
      .where(eq(advisoryWeaknesses.advisoryId, advisory.id)),
    db.select().from(advisorySsvc).where(eq(advisorySsvc.advisoryId, advisory.id)),
  ]);
  // By display ID, else by an Alias: a label set before a rebuild changed the display ID.
  const zeroDay = await readZeroDayLabel(db, [advisory.displayId, ...aliasRows.map((a) => a.id)]);
  const ssvc = ssvcRows[0];
  const cweIds = weaknessRows.map((w) => w.cweId);
  const capecRows =
    cweIds.length === 0
      ? []
      : await db
          .select({ id: capecEntries.id, name: capecEntries.name, cweIds: capecEntries.cweIds })
          .from(capecEntries)
          .where(arrayOverlaps(capecEntries.cweIds, cweIds));
  const byNumber = (a: string, b: string) =>
    Number(a.slice(a.indexOf("-") + 1)) - Number(b.slice(b.indexOf("-") + 1));
  capecRows.sort((a, b) => byNumber(a.id, b.id));

  const readers = new Map(sources.readers.map((r) => [r.sourceId, r]));
  const scores: AdvisoryPageResponse["scores"] = [];
  const remediations: AdvisoryPageResponse["remediations"] = [];
  const seenRemediations = new Set<string>();
  const referenceLists: AdvisoryReference[][] = [];
  for (const record of recordRows) {
    const draft = readDraft(readers.get(record.sourceId), record);
    if (draft === null) continue;
    for (const s of draft.scores) {
      scores.push({ sourceId: record.sourceId, ...s, fromCveRecord: s.fromCveRecord === true });
    }
    for (const r of draft.remediations ?? []) {
      const remediation = { sourceId: record.sourceId, ...r, products: [...r.products] };
      // A CVE in two MSRC months or two CSAF documents repeats the same fix.
      const key = JSON.stringify(remediation);
      if (!seenRemediations.has(key)) remediations.push(remediation);
      seenRemediations.add(key);
    }
    // Shown as links, so only http(s): never `javascript:` or `data:` (ADR-0022).
    referenceLists.push(draft.references.filter((r) => /^https?:\/\//i.test(r.url)));
  }

  return {
    id: advisory.displayId,
    aliases: aliasRows.map((a) => ({ id: a.id, kind: a.kind as AliasKind })),
    title: advisory.title,
    description: advisory.description,
    severity: advisory.severity,
    cvssScore: advisory.cvssScore === null ? null : Number(advisory.cvssScore),
    cvssVersion: advisory.cvssVersion as CvssVersion | null,
    publishedAt: advisory.publishedAt,
    modifiedAt: advisory.modifiedAt,
    firstSeenAt: advisory.firstSeenAt,
    exploitedAt: advisory.exploitedAt,
    epss: epssRows[0]?.score ?? null,
    knownRansomwareUse: advisory.kevRansomwareUse,
    cvssVector: advisory.cvssVector,
    // Sorted by CWE number, as the merge sorts them.
    weaknesses: weaknessRows
      .map((w) => ({
        cweId: w.cweId,
        name: w.name,
        sources: w.sources as string[],
        fromCisaAdp: w.fromCisaAdp,
        attackPatterns: capecRows
          .filter((c) => c.cweIds.includes(w.cweId))
          .map((c) => ({ capecId: c.id, name: c.name })),
      }))
      .sort((a, b) => byNumber(a.cweId, b.cweId)),
    ssvc:
      ssvc === undefined
        ? null
        : {
            exploitation: ssvc.exploitation,
            automatable: ssvc.automatable,
            technicalImpact: ssvc.technicalImpact,
            assessedAt: ssvc.assessedAt,
          },
    hasExploitReference: advisory.hasExploitReference,
    zeroDay:
      zeroDay === null
        ? null
        : { proofUrl: zeroDay.proofUrl, statedBy: zeroDay.statedBy, statedOn: zeroDay.statedOn },
    scores,
    affected: (
      advisory.affected as { sourceId: string; identifier: Identifier; versions: unknown }[]
    ).map((a) => ({
      sourceId: a.sourceId,
      ...identifierLabel(a.identifier),
      versions: a.versions,
    })),
    // Typed as the merge types them: the strongest type any Source gives (ADR-0033).
    references: mergeReferences(...referenceLists),
    remediations,
    products: productRows.map((p) => ({
      slug: p.slug,
      name: p.name,
      tier: p.tier,
      identifier:
        p.kind === null
          ? null
          : identifierLabel({ ...(p.data as object), kind: p.kind } as Identifier),
    })),
    sources: recordRows.map((r) => {
      const attribution = sources.attributionFor(r.sourceId);
      return {
        sourceId: r.sourceId,
        externalId: r.externalId,
        recordUrl: attribution?.recordUrl?.(r.externalId) ?? null,
        fetchedAt: r.fetchedAt,
        attribution: attribution === undefined ? null : attributionResponse(attribution),
      };
    }),
  };
}

/** The raw Source Records an Advisory was built from, or null when there is no such Advisory. */
export async function readAdvisorySourceRecords(
  db: Database,
  idOrAlias: string,
): Promise<AdvisorySourceRecordsResponse | null> {
  const advisory = await findAdvisory(db, idOrAlias);
  if (advisory === null) return null;
  return { items: await readLinkedRecords(db, advisory.id) };
}

/** Attribution as the API sends it: our own text, with absent fields as null. */
export function attributionResponse(a: SourceAttribution) {
  return {
    name: a.name,
    homepage: a.homepage,
    termsUrl: a.termsUrl,
    notice: a.notice ?? null,
    licence: a.licence ?? null,
    licenceUrl: a.licenceUrl ?? null,
  };
}

function identifierLabel(identifier: Identifier) {
  return { kind: identifier.kind, label: describeIdentifier(identifier) };
}

/** The Advisory with this display ID or Alias, or null. */
export async function findAdvisory(db: Database, idOrAlias: string) {
  const id = parseAlias(idOrAlias).id;
  const [row] = await db
    .select({ advisory: advisories })
    .from(advisories)
    .leftJoin(aliases, eq(aliases.advisoryId, advisories.id))
    .where(or(eq(advisories.displayId, id), eq(aliases.alias, id)))
    .limit(1);
  return row?.advisory ?? null;
}

function readLinkedRecords(db: Database, advisoryId: number) {
  return db
    .select({
      sourceId: sourceRecords.sourceId,
      externalId: sourceRecords.externalId,
      fetchedAt: sourceRecords.fetchedAt,
      modifiedAt: sourceRecords.modifiedAt,
      payload: sourceRecords.payload,
    })
    .from(sourceRecords)
    .where(eq(sourceRecords.advisoryId, advisoryId))
    .orderBy(asc(sourceRecords.sourceId), asc(sourceRecords.externalId));
}

/** A record read again by its Source's reader, as the rebuild reads it; null if refused. */
export function readDraft(
  reader: AdvisoryDraftReader | undefined,
  record: { sourceId: string; externalId: string; payload: unknown; modifiedAt: Date | null },
) {
  if (reader === undefined) return null;
  try {
    const draft = reader.read(record);
    // The same fit and check as the rebuild, so a draft it refuses never reaches the page.
    return draft === null
      ? null
      : checkAdvisoryDraft(fitAdvisoryDraftToLimits(draft), record.sourceId);
  } catch {
    return null;
  }
}
