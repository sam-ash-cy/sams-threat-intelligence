import { z } from "zod";
import type { Identifier } from "../domain/identifier.ts";
import type { JsonValue } from "../sources/source.ts";
import { type AdvisoryReference, mergeReferences, REFERENCE_TYPES } from "./advisory-reference.ts";

/**
 * The Advisory draft: what one stored Source Record says about one
 * vulnerability, in a shape every Source shares (ADR-0007, ADR-0026).
 *
 * Each Source adapter registers an `AdvisoryDraftReader` that turns its raw,
 * stored payload into a draft. The merge reads only drafts, never raw
 * payloads, so adding a Source never changes the merge. Readers are pure and
 * run again on every rebuild, so a fixed reader fixes every stored record
 * without fetching anything again.
 */

/**
 * Which kind of Source a draft came from. It ranks the draft when Sources
 * disagree (ADR-0007). Set in our own code when a reader is registered, never
 * taken from Source data, so no Source can promote itself (ADR-0022).
 *
 * - `cve-record`: the official CVE record, as filed by the vendor or researcher (CVE List).
 * - `nvd`: NVD's analysis of a CVE.
 * - `github`: the GitHub Advisory Database.
 * - `wordfence`: Wordfence Intelligence.
 * - `osv`: OSV and the databases it gathers.
 * - `kev`: CISA's Known Exploited Vulnerabilities catalog. The only origin that can mark an Advisory Exploited.
 * - `other`: anything else, ranked last.
 */
export const ADVISORY_ORIGINS = [
  "cve-record",
  "nvd",
  "github",
  "wordfence",
  "osv",
  "kev",
  "other",
] as const;
export type AdvisoryOrigin = (typeof ADVISORY_ORIGINS)[number];

export const CVSS_VERSIONS = ["2.0", "3.0", "3.1", "4.0"] as const;
export type CvssVersion = (typeof CVSS_VERSIONS)[number];

/** One CVSS score a Source published. */
export interface CvssScore {
  readonly version: CvssVersion;
  /** The base score, 0 to 10. */
  readonly score: number;
  readonly vector: string | null;
  /**
   * True when this score was filed in the CVE record itself (by the vendor or
   * researcher), even if another Source relayed it, such as NVD's "Secondary"
   * metrics. Such scores rank first (ADR-0007).
   */
  readonly fromCveRecord?: boolean;
}

/** A weakness (CWE) a Source classifies the vulnerability under (ADR-0044). */
export interface DraftWeakness {
  /** `CWE-` and digits; `NVD-CWE-Other` and `NVD-CWE-noinfo` are never read. */
  readonly cweId: string;
  /** True when it came from CISA's Vulnrichment (the CISA-ADP container of a CVE record). */
  readonly fromCisaAdp?: boolean;
}

/** CISA's SSVC decision points from Vulnrichment (ADR-0044). Each is null when CISA gave none we know. */
export const SSVC_EXPLOITATION_VALUES = ["none", "poc", "active"] as const;
export type SsvcExploitation = (typeof SSVC_EXPLOITATION_VALUES)[number];
export const SSVC_TECHNICAL_IMPACT_VALUES = ["partial", "total"] as const;
export type SsvcTechnicalImpact = (typeof SSVC_TECHNICAL_IMPACT_VALUES)[number];

export interface SsvcDecision {
  readonly exploitation: SsvcExploitation | null;
  readonly automatable: boolean | null;
  readonly technicalImpact: SsvcTechnicalImpact | null;
  /** When CISA made the assessment. */
  readonly assessedAt: Date | null;
}

/** What a vendor tells users to do, as CSAF names its remediation categories (ADR-0046). */
export const REMEDIATION_KINDS = [
  "vendor-fix",
  "workaround",
  "mitigation",
  "no-fix-planned",
  "none-available",
] as const;
export type RemediationKind = (typeof REMEDIATION_KINDS)[number];

/** One vendor remediation from a CSAF or MSRC record, read at page time, never merged (ADR-0046). */
export interface DraftRemediation {
  readonly kind: RemediationKind;
  /** The vendor's own words, as plain text; null when it gave none. */
  readonly details: string | null;
  readonly url: string | null;
  /** The vendor's names for the products it applies to, as published. */
  readonly products: readonly string[];
}

/** A CWE ID as stored: `CWE-` and digits. */
export const CWE_ID_PATTERN = /^CWE-\d{1,7}$/;

/** A Product the draft says is affected, named by an Identifier, with its versions as published. */
export interface AffectedProduct {
  /** Any Identifier kind except `keyword`: package, CPE, WordPress slug, GitHub repository or CVE vendor/product names. */
  readonly identifier: Exclude<Identifier, { kind: "keyword" }>;
  /** The affected version ranges exactly as published; stored, never evaluated (ADR-0011). */
  readonly versions: JsonValue | null;
}

export interface AdvisoryDraft {
  /**
   * Every ID that names this same vulnerability, the record's own ID
   * included: OSV `id` and `aliases`, GitHub `ghsa_id` and `cve_id`, the CVE
   * ID, Wordfence's UUID and `cve`. Never OSV `related`, which names other
   * vulnerabilities (ADR-0007). At least one.
   */
  readonly aliases: readonly string[];
  /** A short title or summary, if the Source has one. */
  readonly title: string | null;
  /** The full description as plain text. */
  readonly description: string | null;
  readonly scores: readonly CvssScore[];
  readonly publishedAt: Date | null;
  readonly modifiedAt: Date | null;
  /** When CISA added it to KEV. Read only from `kev` readers; ignored from any other origin. */
  readonly exploitedAt: Date | null;
  readonly affected: readonly AffectedProduct[];
  /**
   * Reference links, each typed from the Source's own tags, else Other
   * (ADR-0033). WordPress plugin and theme slugs are read from these (ADR-0005).
   */
  readonly references: readonly AdvisoryReference[];
  /** CWE IDs the Source gives (ADR-0044). Left out means none. */
  readonly weaknesses?: readonly DraftWeakness[];
  /** CISA's SSVC decision, read only from `cve-record` readers (ADR-0044). */
  readonly ssvc?: SsvcDecision | null;
  /** KEV's `knownRansomwareCampaignUse`: true for "Known", false for "Unknown". Read only from `kev` readers. */
  readonly knownRansomwareUse?: boolean | null;
  /** Vendor remediations (CSAF, MSRC); shown on the Advisory page only. Left out means none. */
  readonly remediations?: readonly DraftRemediation[];
}

/** A stored Source Record, as a reader receives it. */
export interface StoredSourceRecord {
  readonly sourceId: string;
  readonly externalId: string;
  /** The raw payload, untrusted: validate it before reading (ADR-0022). */
  readonly payload: unknown;
  readonly modifiedAt: Date | null;
}

/**
 * Turns one Source's stored records into drafts. Returns null for a record
 * that is not a live vulnerability: withdrawn, rejected or not an Advisory at
 * all. Throwing marks the record unreadable; the rebuild carries on.
 */
export interface AdvisoryDraftReader {
  readonly sourceId: string;
  readonly origin: AdvisoryOrigin;
  read(record: StoredSourceRecord): AdvisoryDraft | null;
}

/** A checked draft with where it came from, as the merge consumes it. */
export interface SourcedAdvisoryDraft {
  /** `source_records.id`. */
  readonly sourceRecordId: number;
  readonly sourceId: string;
  readonly origin: AdvisoryOrigin;
  /** When the record was fetched; the earliest becomes the Advisory's first-seen time. */
  readonly fetchedAt: Date;
  readonly draft: AdvisoryDraft;
}

// ---------------------------------------------------------------- checking

/** Limits keep one hostile or broken record from swamping the database or the page. */
export const ADVISORY_DRAFT_LIMITS = {
  aliases: 200,
  aliasLength: 200,
  titleLength: 2_000,
  descriptionLength: 100_000,
  scores: 20,
  affected: 2_000,
  references: 1_000,
  referenceLength: 2_000,
  weaknesses: 50,
  remediations: 200,
  remediationDetailsLength: 5_000,
  remediationProducts: 200,
  remediationProductLength: 1_000,
} as const;

const L = ADVISORY_DRAFT_LIMITS;

const shortText = (max: number) => z.string().trim().min(1).max(max);

const affectedIdentifierSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("package"),
    ecosystem: shortText(50),
    name: shortText(300),
  }),
  z.strictObject({ kind: z.literal("cpe"), cpe: shortText(500) }),
  z.strictObject({ kind: z.literal("wordpress-plugin"), slug: shortText(200) }),
  z.strictObject({ kind: z.literal("wordpress-theme"), slug: shortText(200) }),
  z.strictObject({ kind: z.literal("github-repo"), repo: shortText(200) }),
  z.strictObject({ kind: z.literal("cve-name"), vendor: shortText(300), product: shortText(300) }),
]);

const validDate = z.date().refine((d) => !Number.isNaN(d.getTime()), "must be a valid date");

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const advisoryDraftSchema = z.strictObject({
  aliases: z.array(shortText(L.aliasLength)).min(1).max(L.aliases),
  title: z.string().max(L.titleLength).nullable(),
  description: z.string().max(L.descriptionLength).nullable(),
  scores: z
    .array(
      z.strictObject({
        version: z.enum(CVSS_VERSIONS),
        score: z.number().min(0).max(10),
        vector: z.string().max(300).nullable(),
        fromCveRecord: z.boolean().optional(),
      }),
    )
    .max(L.scores),
  publishedAt: validDate.nullable(),
  modifiedAt: validDate.nullable(),
  exploitedAt: validDate.nullable(),
  affected: z
    .array(
      z.strictObject({
        identifier: affectedIdentifierSchema,
        versions: jsonValueSchema.nullable(),
      }),
    )
    .max(L.affected),
  references: z
    .array(
      z.strictObject({ url: z.string().max(L.referenceLength), type: z.enum(REFERENCE_TYPES) }),
    )
    .max(L.references),
  weaknesses: z
    .array(
      z.strictObject({
        cweId: z.string().regex(CWE_ID_PATTERN),
        fromCisaAdp: z.boolean().optional(),
      }),
    )
    .max(L.weaknesses)
    .optional(),
  ssvc: z
    .strictObject({
      exploitation: z.enum(SSVC_EXPLOITATION_VALUES).nullable(),
      automatable: z.boolean().nullable(),
      technicalImpact: z.enum(SSVC_TECHNICAL_IMPACT_VALUES).nullable(),
      assessedAt: validDate.nullable(),
    })
    .nullable()
    .optional(),
  knownRansomwareUse: z.boolean().nullable().optional(),
  remediations: z
    .array(
      z.strictObject({
        kind: z.enum(REMEDIATION_KINDS),
        details: z.string().max(L.remediationDetailsLength).nullable(),
        url: z.string().max(L.referenceLength).nullable(),
        products: z.array(shortText(L.remediationProductLength)).max(L.remediationProducts),
      }),
    )
    .max(L.remediations)
    .optional(),
});

export class InvalidAdvisoryDraftError extends Error {
  constructor(sourceId: string, problem: string) {
    super(`A reader for Source "${sourceId}" produced an Advisory draft that ${problem}`);
    this.name = "InvalidAdvisoryDraftError";
  }
}

/** Postgres text refuses NUL characters and lone UTF-16 surrogates. */
function hasUnstorableText(value: unknown): boolean {
  if (typeof value === "string") return value.includes("\u0000") || !value.isWellFormed();
  if (Array.isArray(value)) return value.some(hasUnstorableText);
  if (value !== null && typeof value === "object" && !(value instanceof Date)) {
    return Object.entries(value).some(([k, v]) => hasUnstorableText(k) || hasUnstorableText(v));
  }
  return false;
}

/**
 * Trims a reader's draft to `ADVISORY_DRAFT_LIMITS` instead of losing it: a
 * big upstream record (an NVD CVE with thousands of CPE matches, say) keeps
 * its first entries. Duplicates go first; aliases, references and affected
 * Identifiers too long to store are dropped. Runs before `checkAdvisoryDraft`,
 * which still refuses anything of the wrong shape.
 */
export function fitAdvisoryDraftToLimits(draft: AdvisoryDraft): AdvisoryDraft {
  const unique = <T>(items: readonly T[], key: (item: T) => string) => {
    const seen = new Map<string, T>();
    for (const item of items) if (!seen.has(key(item))) seen.set(key(item), item);
    return [...seen.values()];
  };
  const shortStrings = (items: readonly string[], max: number, count: number) =>
    unique(
      items.map((s) => s.trim()).filter((s) => s !== "" && s.length <= max),
      (s) => s,
    ).slice(0, count);
  return {
    ...draft,
    aliases: shortStrings(draft.aliases, L.aliasLength, L.aliases),
    // toWellFormed: a cut through an emoji would leave half of it, which Postgres refuses.
    title: draft.title === null ? null : draft.title.slice(0, L.titleLength).toWellFormed(),
    description:
      draft.description === null
        ? null
        : draft.description.slice(0, L.descriptionLength).toWellFormed(),
    scores: draft.scores.slice(0, L.scores),
    publishedAt: withinIsoYears(draft.publishedAt),
    modifiedAt: withinIsoYears(draft.modifiedAt),
    exploitedAt: withinIsoYears(draft.exploitedAt),
    affected: unique(
      draft.affected.filter((a) => affectedIdentifierSchema.safeParse(a.identifier).success),
      (a) => JSON.stringify(a),
    ).slice(0, L.affected),
    // A URL listed twice keeps its strongest type (ADR-0033).
    references: mergeReferences(
      draft.references
        .map((r) => ({ ...r, url: r.url.trim() }))
        .filter((r) => r.url !== "" && r.url.length <= L.referenceLength),
    ).slice(0, L.references),
    ...(draft.weaknesses === undefined
      ? {}
      : {
          weaknesses: unique(
            draft.weaknesses.filter((w) => CWE_ID_PATTERN.test(w.cweId)),
            (w) => `${w.cweId} ${w.fromCisaAdp === true}`,
          ).slice(0, L.weaknesses),
        }),
    ...(draft.remediations === undefined
      ? {}
      : {
          remediations: draft.remediations.slice(0, L.remediations).map((r) => ({
            ...r,
            details:
              r.details === null
                ? null
                : r.details.slice(0, L.remediationDetailsLength).toWellFormed(),
            // Shown as a link, so only http(s) (ADR-0022).
            url:
              r.url !== null && /^https?:\/\//i.test(r.url) && r.url.length <= L.referenceLength
                ? r.url
                : null,
            products: shortStrings(r.products, L.remediationProductLength, L.remediationProducts),
          })),
        }),
    ...(draft.ssvc == null
      ? {}
      : { ssvc: { ...draft.ssvc, assessedAt: withinIsoYears(draft.ssvc.assessedAt) } }),
  };
}

/** A date past year 9999 has no ISO 8601 form the API can send, so it counts as unknown. */
export function withinIsoYears(date: Date | null): Date | null {
  if (date === null) return null;
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? date : null;
}

/**
 * Checks a reader's output before the merge trusts it (ADR-0022): the right
 * shape, sane sizes, scores in range, real dates, storable text. The message
 * names the problem's field path only, never the record's content.
 */
export function checkAdvisoryDraft(draft: unknown, sourceId: string): AdvisoryDraft {
  const parsed = advisoryDraftSchema.safeParse(draft);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join(".") ?? "";
    const where = path === "" ? "" : ` in "${path}"`;
    throw new InvalidAdvisoryDraftError(
      sourceId,
      issue?.code === "unrecognized_keys"
        ? `has unexpected fields${where}`
        : path === ""
          ? "has the wrong shape"
          : `has an invalid "${path}"`,
    );
  }
  if (hasUnstorableText(parsed.data)) {
    throw new InvalidAdvisoryDraftError(sourceId, "has text the database cannot store");
  }
  return parsed.data as AdvisoryDraft;
}
