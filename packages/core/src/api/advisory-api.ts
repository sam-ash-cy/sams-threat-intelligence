import { z } from "zod";
import { osvEcosystemNameSchema } from "../category/advisory-filter.ts";
import { SEVERITIES } from "../domain/advisory.ts";
import { MATCH_TIERS } from "../domain/identifier.ts";
import {
  CVSS_VERSIONS,
  REMEDIATION_KINDS,
  SSVC_EXPLOITATION_VALUES,
  SSVC_TECHNICAL_IMPACT_VALUES,
} from "../merge/advisory-draft.ts";
import { REFERENCE_TYPES } from "../merge/advisory-reference.ts";
import {
  commaList,
  identifierLabelSchema,
  isoDateTime,
  MAX_FOLLOWED_PRODUCTS,
  pageLimitSchema,
  pageOffsetSchema,
  queryBoolean,
  searchTextSchema,
  slugSchema,
  sourceAttributionSchema,
  sourceIdSchema,
} from "./api-fields.ts";
import { pageCursorSchema } from "./page-cursor.ts";

/**
 * The Advisory routes:
 *
 *   GET /api/advisories                       the latest Advisories, filtered, newest first
 *   GET /api/advisories.csv                   the same list as CSV, every page up to a cap
 *   GET /api/advisories/:id                   one Advisory, by its display ID or any Alias
 *   GET /api/advisories/:id/source-records    the raw Source Records it was built from
 */

/** A date (`2026-12-01`, UTC) or an ISO date-time; a date alone means its start, or with `endOfDay` its last millisecond. */
const dateOrDateTime = (endOfDay: boolean) =>
  z
    .union([z.iso.date(), z.iso.datetime({ offset: true })])
    .transform((text) =>
      endOfDay && text.length === 10 ? new Date(`${text}T23:59:59.999Z`) : new Date(text),
    );

/** The orders of `GET /api/advisories`. */
export const ADVISORY_SORTS = ["published", "exploited", "score"] as const;
export type AdvisorySort = (typeof ADVISORY_SORTS)[number];

/** How many Sources one list may filter by at once. */
export const MAX_SOURCES_PER_FILTER = 8;

/** `GET /api/advisories` query. Every filter is optional; together they all apply. */
export const advisoryListQuerySchema = z.object({
  /** Severities to show, e.g. `critical,high`. */
  severity: commaList(z.enum(SEVERITIES), SEVERITIES.length).optional(),
  /** `true`: only Exploited Advisories (in CISA KEV). */
  exploited: queryBoolean.optional(),
  /** Only Advisories matching a Product in this Category. */
  category: slugSchema.optional(),
  /** Only Advisories matching one of these Products, e.g. a Visitor's Follows. */
  product: commaList(slugSchema, MAX_FOLLOWED_PRODUCTS).optional(),
  /**
   * Only Advisories matching a Product of one of these Vendors, including
   * Products added later. With `product`, either one counts: the
   * Following view.
   */
  vendor: commaList(slugSchema, 200).optional(),
  /** Only Advisories built from a record of one of these Sources, e.g. `nvd,ghsa`. */
  source: commaList(sourceIdSchema, MAX_SOURCES_PER_FILTER).optional(),
  /**
   * Only Advisories naming a package in this OSV ecosystem, e.g. `npm`. Alone,
   * it reads every such Advisory, matched to the Catalog or not, like an
   * advisory-filter Category.
   */
  ecosystem: osvEcosystemNameSchema.optional(),
  /** With `ecosystem`: only Advisories naming this package of it, by its exact name. */
  package: z.string().trim().min(1).max(300).optional(),
  /** Published on or after this date (`2026-12-01`, UTC, or a full ISO date-time). */
  publishedFrom: dateOrDateTime(false).optional(),
  /** Published on or before this date (`2026-12-01` includes that whole UTC day) or ISO date-time. */
  publishedTo: dateOrDateTime(true).optional(),
  /**
   * Words in the title or description, or an exact Alias, with the search's field
   * filters (`kev:true cwe:89 epss>0.5`), as `GET /api/search` reads them.
   */
  q: searchTextSchema.optional(),
  /** Added to CISA KEV on or after this date (`2026-12-01`, UTC, or a full ISO date-time). */
  exploitedFrom: dateOrDateTime(false).optional(),
  /** `true`: only Advisories the Admin labelled zero-day. */
  zeroDay: queryBoolean.optional(),
  /** `true`: also count possible (keyword) Matches, hidden by default. */
  possible: queryBoolean.optional(),
  /**
   * `published` (default): newest published first. `exploited`: newest added
   * to CISA KEV first, so only Exploited Advisories. `score`: highest CVSS
   * score first, unscored last.
   */
  sort: z.enum(ADVISORY_SORTS).optional(),
  /** `nextCursor` from the previous page, from a list in the same sort. */
  cursor: pageCursorSchema.optional(),
  limit: pageLimitSchema,
  /** Items to skip, for a page by number; with `cursor`, counted after it. */
  offset: pageOffsetSchema,
});
export type AdvisoryListQuery = z.output<typeof advisoryListQuerySchema>;

/** A Product an Advisory affects, and how sure the Match is. */
export const matchedProductSchema = z.object({
  slug: z.string(),
  name: z.string(),
  tier: z.enum(MATCH_TIERS),
});

/** One row of an Advisory list ("The Advisory row"). */
export const advisorySummarySchema = z.object({
  /** The display ID: the CVE when there is one. */
  id: z.string(),
  title: z.string(),
  severity: z.enum(SEVERITIES),
  cvssScore: z.number().nullable(),
  cvssVersion: z.enum(CVSS_VERSIONS).nullable(),
  publishedAt: isoDateTime.nullable(),
  /** When CISA added it to KEV; null when not Exploited. */
  exploitedAt: isoDateTime.nullable(),
  /** The Catalog Products it matches, exact first; possible ones only with `possible=true`. */
  products: z.array(matchedProductSchema),
});
export type AdvisorySummary = z.output<typeof advisorySummarySchema>;

/** The Admin's zero-day label: "Exploited before a fix", with its proof. */
export const zeroDayLabelSchema = z.object({
  proofUrl: z.string(),
  statedBy: z.string(),
  statedOn: z.iso.date(),
});

/**
 * An Advisory in a list, with how many Bulletins name it, one link from
 * several feeds once, whether a Source states a fixed version,
 * and its zero-day label.
 */
export const advisoryListItemSchema = advisorySummarySchema.extend({
  bulletinCount: z.number().int(),
  /** Some Source states a version that fixes it; false is "no fixed version stated", not "unfixed". */
  fixStated: z.boolean(),
  zeroDay: zeroDayLabelSchema.nullable(),
});
export type AdvisoryListItem = z.output<typeof advisoryListItemSchema>;

export const advisoryListResponseSchema = z.object({
  items: z.array(advisoryListItemSchema),
  /** How many Advisories pass the filters, over every page. */
  total: z.number().int().min(0),
  /** How many pass every filter but severity, at each severity: the counts beside the severity filter. */
  bySeverity: z.record(z.enum(SEVERITIES), z.number().int().min(0)),
  /** Pass as `cursor` for the next page; null on the last page. */
  nextCursor: z.string().nullable(),
});
export type AdvisoryListResponse = z.output<typeof advisoryListResponseSchema>;

/** One vendor fix, workaround or mitigation from a CSAF or MSRC record. */
export const vendorRemediationSchema = z.object({
  sourceId: z.string(),
  kind: z.enum(REMEDIATION_KINDS),
  details: z.string().nullable(),
  url: z.string().nullable(),
  /** The vendor's own product names, as published; not Catalog Products. */
  products: z.array(z.string()),
});

/** `GET /api/advisories/:id`: everything the Advisory page shows. */
export const advisoryPageResponseSchema = z.object({
  id: z.string(),
  aliases: z.array(z.object({ id: z.string(), kind: z.enum(["CVE", "GHSA", "PKSA", "OTHER"]) })),
  title: z.string(),
  description: z.string(),
  severity: z.enum(SEVERITIES),
  cvssScore: z.number().nullable(),
  cvssVersion: z.enum(CVSS_VERSIONS).nullable(),
  publishedAt: isoDateTime.nullable(),
  modifiedAt: isoDateTime.nullable(),
  firstSeenAt: isoDateTime,
  exploitedAt: isoDateTime.nullable(),
  /** FIRST's latest EPSS estimate for its CVE; null means no data, never zero. */
  epss: z
    .object({
      cveId: z.string(),
      score: z.number(),
      percentile: z.number(),
      scoreDate: z.iso.date(),
      modelVersion: z.string(),
    })
    .nullable(),
  /** KEV's ransomware flag: true "Known", false "Unknown", null when not in KEV. */
  knownRansomwareUse: z.boolean().nullable(),
  /** The chosen score's vector. */
  cvssVector: z.string().nullable(),
  /** The CWEs it is classified under, with the Sources that gave each. */
  weaknesses: z.array(
    z.object({
      cweId: z.string(),
      /** MITRE's name for it; null until the CWE catalogue lists it. */
      name: z.string().nullable(),
      sources: z.array(z.string()),
      fromCisaAdp: z.boolean(),
      /** CAPEC attack patterns that MITRE relates to this CWE, by number. */
      attackPatterns: z.array(z.object({ capecId: z.string(), name: z.string() })),
    }),
  ),
  /** CISA's SSVC decision from Vulnrichment; null when CISA gave none. Not KEV. */
  ssvc: z
    .object({
      exploitation: z.enum(SSVC_EXPLOITATION_VALUES).nullable(),
      automatable: z.boolean().nullable(),
      technicalImpact: z.enum(SSVC_TECHNICAL_IMPACT_VALUES).nullable(),
      assessedAt: isoDateTime.nullable(),
    })
    .nullable(),
  /** Some reference is typed Exploit: a link, not exploitation in the wild. */
  hasExploitReference: z.boolean(),
  /** The Admin's zero-day label: "Exploited before a fix", with its proof; null when unset. */
  zeroDay: zeroDayLabelSchema.nullable(),
  /** Every Source's CVSS scores; `cvssScore` above is the one chosen. */
  scores: z.array(
    z.object({
      sourceId: z.string(),
      version: z.enum(CVSS_VERSIONS),
      score: z.number(),
      vector: z.string().nullable(),
      fromCveRecord: z.boolean(),
    }),
  ),
  /** Affected Identifiers and their versions exactly as each Source published them. */
  affected: z.array(identifierLabelSchema.extend({ sourceId: z.string(), versions: z.unknown() })),
  /** Reference links from every Source, each once, typed as the merge types them. */
  references: z.array(z.object({ url: z.string(), type: z.enum(REFERENCE_TYPES) })),
  /** Vendor fixes, workarounds and mitigations from CSAF and MSRC records. */
  remediations: z.array(vendorRemediationSchema),
  /** Every Matched Product, possible ones included; `identifier` is what matched, if still listed. */
  products: z.array(matchedProductSchema.extend({ identifier: identifierLabelSchema.nullable() })),
  /** Each Source Record it was built from, with a link to the original and its terms. */
  sources: z.array(
    z.object({
      sourceId: z.string(),
      externalId: z.string(),
      /** The record on the Source's own site, when it has a page per record. */
      recordUrl: z.string().nullable(),
      fetchedAt: isoDateTime,
      /** Null for a Source no longer registered. */
      attribution: sourceAttributionSchema.nullable(),
    }),
  ),
});
export type AdvisoryPageResponse = z.output<typeof advisoryPageResponseSchema>;

/** `GET /api/advisories/:id/source-records`: the raw records, shown only as escaped text. */
export const advisorySourceRecordsResponseSchema = z.object({
  items: z.array(
    z.object({
      sourceId: z.string(),
      externalId: z.string(),
      fetchedAt: isoDateTime,
      modifiedAt: isoDateTime.nullable(),
      /** The payload exactly as the Source sent it: untrusted, render as text only. */
      payload: z.unknown(),
    }),
  ),
});
export type AdvisorySourceRecordsResponse = z.output<typeof advisorySourceRecordsResponseSchema>;
