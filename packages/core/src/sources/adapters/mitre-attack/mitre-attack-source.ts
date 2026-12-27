import { z } from "zod";
import type { SourceRecordDraft } from "../../../domain/source.ts";
import {
  cleanThreatName,
  MAX_THREAT_ALIASES,
  MAX_THREAT_DESCRIPTION_CHARACTERS,
  MAX_THREAT_NAME_CHARACTERS,
  otherThreatNames,
  plainThreatDescription,
  THREAT_PROFILE_KINDS,
} from "../../../domain/threat-profile.ts";
import type { Source, SourceSyncInput, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { JsonStreamError } from "../wordfence/read-json-object-entries.ts";
import { readJsonArrayItems } from "./read-json-array-items.ts";

/**
 * MITRE ATT&CK for Enterprise: groups, software, campaigns and
 * techniques, and the relations ATT&CK states between them, from the STIX 2.1
 * bundle MITRE publishes on GitHub. A `dataset` Source: one conditional
 * download a week (an unchanged file costs a 304), read as a stream, so the
 * 55 MiB bundle is never held whole.
 *
 *   GET https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json
 *
 * Each profile and relation becomes one Source Record holding only the fields
 * we read (`attackRecordSchema`); after the Sync the runner rebuilds
 * `threat_profiles` from the stored records (`builds`). A revoked or
 * deprecated object is stored as `retired`, so its earlier record stops
 * counting. Everything else in the bundle (mitigations, detections, data
 * sources, matrices) is passed over.
 */

export const MITRE_ATTACK_SOURCE_ID = "mitre-attack";
export const MITRE_ATTACK_HOST = "raw.githubusercontent.com";
export const MITRE_ATTACK_URL = `https://${MITRE_ATTACK_HOST}/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json`;

/** The bundle was 55 MiB in December 2026; room to grow, still bounded. */
const MAX_BUNDLE_BYTES = 256 * 1024 * 1024;
/** The longest one STIX object may be: the collection object, which lists every other, was 5 MiB in 2026. */
const MAX_OBJECT_CHARACTERS = 32 * 1024 * 1024;

const STIX_TYPE_TO_KIND = {
  "intrusion-set": "actor",
  malware: "malware",
  tool: "tool",
  campaign: "campaign",
  "attack-pattern": "technique",
} as const satisfies Record<string, (typeof THREAT_PROFILE_KINDS)[number]>;

/** The ATT&CK relations we keep; `mitigates`, `detects` and `revoked-by` are not profile relations. */
export const ATTACK_RELATION_TYPES = ["uses", "attributed-to", "subtechnique-of"] as const;

const stixIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,40}--[0-9a-f-]{36}$/);
/** G0007, S0154, C0010, T1059 or T1059.001. */
export const attackIdSchema = z.string().regex(/^(?:[GSC][0-9]{4}|T[0-9]{4}(?:\.[0-9]{3})?)$/);

/** What we keep of one ATT&CK object, as stored in its Source Record. */
export const attackRecordSchema = z.discriminatedUnion("record", [
  z.object({
    record: z.literal("profile"),
    stixId: stixIdSchema,
    kind: z.enum(THREAT_PROFILE_KINDS),
    name: z.string().min(1).max(MAX_THREAT_NAME_CHARACTERS),
    description: z.string().max(MAX_THREAT_DESCRIPTION_CHARACTERS),
    aliases: z.array(z.string().min(1).max(MAX_THREAT_NAME_CHARACTERS)).max(MAX_THREAT_ALIASES),
    retired: z.boolean(),
  }),
  z.object({
    record: z.literal("relation"),
    type: z.enum(ATTACK_RELATION_TYPES),
    from: stixIdSchema,
    to: stixIdSchema,
    retired: z.boolean(),
  }),
]);
export type AttackRecord = z.output<typeof attackRecordSchema>;

/** The fields read from a STIX object; everything else is ignored. */
const stixObjectSchema = z.object({
  type: z.string(),
  id: z.string(),
  modified: z.iso.datetime({ offset: true }).optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  x_mitre_aliases: z.array(z.string()).optional(),
  revoked: z.boolean().optional(),
  x_mitre_deprecated: z.boolean().optional(),
  external_references: z
    .array(z.object({ source_name: z.string(), external_id: z.string().optional() }))
    .optional(),
  relationship_type: z.string().optional(),
  source_ref: z.string().optional(),
  target_ref: z.string().optional(),
});

/** One bundle item as a draft, `skip` for a type we do not keep, or `bad` when it does not check out. */
export function readAttackObject(value: unknown): SourceRecordDraft | "skip" | "bad" {
  const parsed = stixObjectSchema.safeParse(value);
  if (!parsed.success) return "bad";
  const o = parsed.data;
  const retired = o.revoked === true || o.x_mitre_deprecated === true;
  const modifiedAt = o.modified === undefined ? null : new Date(o.modified);
  let externalId: string;
  let record: unknown;
  if (o.type === "relationship") {
    if (!(ATTACK_RELATION_TYPES as readonly string[]).includes(o.relationship_type ?? "")) {
      return "skip";
    }
    externalId = o.id;
    record = {
      record: "relation",
      type: o.relationship_type,
      from: o.source_ref,
      to: o.target_ref,
      retired,
    };
  } else if (Object.hasOwn(STIX_TYPE_TO_KIND, o.type)) {
    const kind = STIX_TYPE_TO_KIND[o.type as keyof typeof STIX_TYPE_TO_KIND];
    const attackId = o.external_references?.find((r) => r.source_name === "mitre-attack");
    const name = cleanThreatName(o.name ?? "");
    externalId = attackId?.external_id ?? "";
    record = {
      record: "profile",
      stixId: o.id,
      kind,
      name,
      description: plainThreatDescription(o.description ?? ""),
      aliases: otherThreatNames(name, [...(o.aliases ?? []), ...(o.x_mitre_aliases ?? [])]),
      retired,
    };
  } else {
    return "skip";
  }
  const checked = attackRecordSchema.safeParse(record);
  const idOk =
    checked.success &&
    (checked.data.record === "relation" || attackIdSchema.safeParse(externalId).success);
  if (!checked.success || !idOk) return "bad";
  return { sourceId: MITRE_ATTACK_SOURCE_ID, externalId, payload: checked.data, modifiedAt };
}

/** The ATT&CK page of a profile, from its ID: `T1059.001` is `/techniques/T1059/001`. */
export function attackPageUrl(
  kind: (typeof THREAT_PROFILE_KINDS)[number],
  attackId: string,
): string {
  const section = {
    actor: "groups",
    malware: "software",
    tool: "software",
    campaign: "campaigns",
    technique: "techniques",
  }[kind];
  return `https://attack.mitre.org/${section}/${attackId.split(".").map(encodeURIComponent).join("/")}`;
}

export const mitreAttackSource: Source = {
  id: MITRE_ATTACK_SOURCE_ID,
  route: "dataset",
  key: "none",
  // One request a Sync; this only guards against a runaway.
  rateLimit: { requests: 2, perSeconds: 10 },
  allowedHosts: [MITRE_ATTACK_HOST],
  maxResponseBytes: MAX_BUNDLE_BYTES,
  timeoutMs: 5 * 60_000,
  syncIntervalMinutes: 7 * 24 * 60,
  builds: "threat-profiles",
  attribution: {
    name: "MITRE ATT&CK®",
    homepage: "https://attack.mitre.org/",
    termsUrl: "https://attack.mitre.org/resources/legal-and-branding/terms-of-use/",
    notice:
      "© 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation. MITRE ATT&CK® and ATT&CK® are registered trademarks of The MITRE Corporation.",
  },
  terms: {
    credit: "Threat groups, software, campaigns and techniques from MITRE ATT&CK®.",
    store: "full",
    display: "full",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-24",
    review: "reviewed",
    caveats:
      "MITRE grants a non-exclusive, royalty-free licence to use, reproduce and distribute ATT&CK, commercially too, provided MITRE's copyright designation and licence are reproduced with any copy. The ATT&CK name and logo are MITRE trademarks: no logo, and no suggestion that MITRE endorses the site.",
  },
  sync: syncMitreAttack,
};

async function* syncMitreAttack({
  request,
  note = () => {},
  recordSkip,
}: SourceSyncInput): AsyncGenerator<SourceRecordDraft, SyncCursor | undefined, void> {
  const response = await request.fetch(MITRE_ATTACK_URL, { conditional: true, stream: true });
  if (response.notModified) return undefined;
  const invalid = (cause?: unknown) =>
    new SourceFetchError(
      "invalid-response",
      `Response from ${describeUrlForErrors(response.url)} is not an ATT&CK STIX bundle`,
      cause === undefined ? undefined : { cause },
    );
  let profiles = 0;
  let unreadable = 0;
  try {
    for await (const item of readJsonArrayItems(response.bodyChunks(), {
      arrayKey: "objects",
      maxItemCharacters: MAX_OBJECT_CHARACTERS,
    })) {
      const draft = item.malformed ? "bad" : readAttackObject(item.value);
      if (draft === "skip") continue;
      if (draft === "bad") {
        unreadable += 1;
        continue;
      }
      if ((draft.payload as AttackRecord).record === "profile") profiles += 1;
      yield draft;
    }
  } catch (error) {
    if (error instanceof JsonStreamError) throw invalid(error);
    throw error;
  } finally {
    await response.discardBody();
  }
  // Unreadable objects have no ID safe to record, so they are counted and recorded as one skip.
  if (unreadable > 0) {
    note(`left out ${unreadable} ATT&CK object(s) without the expected shape`);
    recordSkip?.({ kind: "skipped-record", key: "unknown", reason: "unreadable" });
  }
  if (profiles === 0) throw invalid();
  return undefined;
}
