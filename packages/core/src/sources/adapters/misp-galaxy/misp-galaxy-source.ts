import { z } from "zod";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import {
  MAX_THREAT_ALIASES,
  MAX_THREAT_DESCRIPTION_CHARACTERS,
  MAX_THREAT_NAME_CHARACTERS,
  otherThreatNames,
  plainThreatDescription,
  THREAT_RELATION_TYPE_PATTERN,
} from "../../../domain/threat-profile.ts";
import type { Source } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";

/**
 * The MISP galaxy's threat-actor and tool clusters (ADR-0052): MISP's own
 * curated lists, CC0 or BSD-2-Clause. A `dataset` Source, read whole once a
 * week (each file is under 2 MiB). Other clusters are left out: some, such as
 * Malpedia's, are non-commercial (ADR-0043), and the ransomware cluster is
 * compiled from third-party lists of unclear terms.
 *
 *   GET https://raw.githubusercontent.com/MISP/misp-galaxy/main/clusters/threat-actor.json
 *   GET https://raw.githubusercontent.com/MISP/misp-galaxy/main/clusters/tool.json
 *
 * Each cluster value becomes one Source Record (`mispClusterRecordSchema`,
 * keyed by its UUID); the runner then rebuilds `threat_profiles` (`builds`).
 * A value is linked to an ATT&CK profile only when it cites the ATT&CK ID
 * (an attack.mitre.org link in its refs) or names the ATT&CK object's UUID
 * in `related`; never by name.
 */

export const MISP_GALAXY_SOURCE_ID = "misp-galaxy";
export const MISP_GALAXY_HOST = "raw.githubusercontent.com";
const CLUSTERS_URL = `https://${MISP_GALAXY_HOST}/MISP/misp-galaxy/main/clusters`;

/** The clusters read, and the kind of profile each value becomes. */
export const MISP_GALAXY_CLUSTERS = {
  "threat-actor": { url: `${CLUSTERS_URL}/threat-actor.json`, kind: "actor" },
  tool: { url: `${CLUSTERS_URL}/tool.json`, kind: "tool" },
} as const;
type ClusterName = keyof typeof MISP_GALAXY_CLUSTERS;

const MAX_CLUSTER_BYTES = 32 * 1024 * 1024;
const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const ATTACK_LINK =
  /^https:\/\/attack\.mitre\.org\/(?:groups|software|campaigns)\/([GSC][0-9]{4})\/?$/;

/** What we keep of one cluster value, as stored in its Source Record. */
export const mispClusterRecordSchema = z.object({
  cluster: z.enum(Object.keys(MISP_GALAXY_CLUSTERS) as [ClusterName, ...ClusterName[]]),
  name: z.string().min(1).max(MAX_THREAT_NAME_CHARACTERS),
  description: z.string().max(MAX_THREAT_DESCRIPTION_CHARACTERS),
  aliases: z.array(z.string().min(1).max(MAX_THREAT_NAME_CHARACTERS)).max(MAX_THREAT_ALIASES),
  /** ATT&CK IDs its refs link to, sorted. */
  attackIds: z.array(z.string().regex(/^[GSC][0-9]{4}$/)).max(20),
  /** Its `related` entries: another value's UUID (MISP's or an ATT&CK object's) and how. */
  related: z
    .array(z.object({ uuid: uuidSchema, type: z.string().regex(THREAT_RELATION_TYPE_PATTERN) }))
    .max(500),
});
export type MispClusterRecord = z.output<typeof mispClusterRecordSchema>;

/** The fields read from a cluster value; the rest of `meta` is ignored. */
const clusterValueSchema = z.object({
  uuid: z.string(),
  value: z.string(),
  description: z.string().optional(),
  meta: z
    .object({
      synonyms: z.array(z.string()).optional(),
      refs: z.array(z.string()).optional(),
    })
    .loose()
    .optional(),
  related: z.array(z.object({ "dest-uuid": z.string(), type: z.string() }).loose()).optional(),
});

/** One cluster value as a draft, or `bad` (with an ID safe to record) when it does not check out. */
export function readMispClusterValue(
  cluster: ClusterName,
  value: unknown,
): SourceRecordDraft | { bad: string } {
  const parsed = clusterValueSchema.safeParse(value);
  if (!parsed.success) return { bad: "unknown" };
  const v = parsed.data;
  const name = v.value.trim().slice(0, MAX_THREAT_NAME_CHARACTERS);
  const attackIds = new Set<string>();
  for (const ref of v.meta?.refs ?? []) {
    const id = ATTACK_LINK.exec(ref)?.[1];
    if (id !== undefined) attackIds.add(id);
  }
  const record = mispClusterRecordSchema.safeParse({
    cluster,
    name,
    description: plainThreatDescription(v.description ?? ""),
    aliases: otherThreatNames(name, v.meta?.synonyms ?? []),
    attackIds: [...attackIds].sort(),
    related: (v.related ?? [])
      .map((r) => ({ uuid: r["dest-uuid"].toLowerCase(), type: r.type.trim() }))
      .filter(
        (r) => uuidSchema.safeParse(r.uuid).success && THREAT_RELATION_TYPE_PATTERN.test(r.type),
      ),
  });
  const uuid = v.uuid.toLowerCase();
  if (!record.success || !uuidSchema.safeParse(uuid).success) {
    return { bad: uuidSchema.safeParse(uuid).success ? uuid : "unknown" };
  }
  return {
    sourceId: MISP_GALAXY_SOURCE_ID,
    externalId: uuid,
    payload: record.data,
    modifiedAt: null,
  };
}

const clusterFileSchema = z.object({ values: z.array(z.unknown()) });

export const mispGalaxySource: Source = {
  id: MISP_GALAXY_SOURCE_ID,
  route: "dataset",
  key: "none",
  rateLimit: { requests: 2, perSeconds: 10 },
  allowedHosts: [MISP_GALAXY_HOST],
  maxResponseBytes: MAX_CLUSTER_BYTES,
  timeoutMs: 2 * 60_000,
  syncIntervalMinutes: 7 * 24 * 60,
  builds: "threat-profiles",
  attribution: {
    name: "MISP galaxy",
    homepage: "https://github.com/MISP/misp-galaxy",
    termsUrl: "https://github.com/MISP/misp-galaxy/blob/main/LICENSE.md",
    licence: "CC0-1.0 or BSD-2-Clause",
    notice:
      "Threat actor and tool clusters from the MISP galaxy (https://github.com/MISP/misp-galaxy), dual-licensed CC0 1.0 or BSD 2-Clause.",
  },
  terms: {
    credit: "Threat actor and tool profiles from the MISP project's galaxy clusters.",
    store: "full",
    display: "full",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-24",
    review: "reviewed",
    caveats:
      "Only the threat-actor and tool clusters are read: other clusters copy sources with their own terms, some non-commercial.",
  },
  async *sync({ request, recordSkip }) {
    for (const [cluster, { url }] of Object.entries(MISP_GALAXY_CLUSTERS) as [
      ClusterName,
      (typeof MISP_GALAXY_CLUSTERS)[ClusterName],
    ][]) {
      const response = await request.fetch(url);
      const file = clusterFileSchema.safeParse(response.json());
      const invalid = new SourceFetchError(
        "invalid-response",
        `Response from ${describeUrlForErrors(response.url)} is not a MISP galaxy cluster`,
      );
      if (!file.success) throw invalid;
      let good = 0;
      for (const value of file.data.values) {
        const draft = readMispClusterValue(cluster, value);
        if ("bad" in draft) {
          recordSkip?.({ kind: "skipped-record", key: draft.bad, reason: "unreadable" });
          continue;
        }
        good += 1;
        yield draft;
      }
      if (good === 0) throw invalid;
    }
    return undefined;
  },
};
