/**
 * The database schema. One TypeScript definition gives the row types
 * and, through drizzle-kit, the committed SQL migrations in ../migrations.
 *
 * It holds the Catalog, Sources and Sync cursors, raw Source Records,
 * Advisories and Aliases, Matches with their tier, and Bulletins.
 *
 * Conventions: identity primary keys, timestamptz everywhere, a unique
 * constraint on every natural key so that every write can be an idempotent upsert.
 */
import {
  type AdvisoryFilter,
  CATEGORY_KINDS,
  type CatalogFeedTerms,
  type CategoryIcon,
  type CategoryLink,
  COVERAGE_STATUSES,
  IDENTIFIER_KINDS,
  LOGO_TYPES,
  MATCH_DECISIONS,
  MATCH_TIERS,
  PUBLISHER_KINDS,
  ROUTES,
  SEVERITIES,
  SOURCE_SKIP_KINDS,
  SSVC_EXPLOITATION_VALUES,
  SSVC_TECHNICAL_IMPACT_VALUES,
  THREAT_PROFILE_KINDS,
  THREAT_RELATION_CLAIMS,
  VENDOR_NAME_KINDS,
  WATCH_ALL_KINDS,
} from "@sti/core";
import { type SQLWrapper, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { jsonb } from "./jsonb-column.ts";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow();
const tsz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Builds `col IN ('a', 'b')` for a check constraint from a TypeScript list. */
const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} IN (${values.map((v) => `'${v.replaceAll("'", "''")}'`).join(", ")})`);

// ---------------------------------------------------------------- Catalog

export const categories = pgTable(
  "categories",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull().unique(),
    /** Identifier kinds this Category watches in full, sorted. */
    watchAll: text("watch_all").array().notNull().default(sql`'{}'::text[]`),
    /** What fills its main list. */
    kind: text("kind", { enum: CATEGORY_KINDS }).notNull().default("products"),
    description: text("description"),
    /** One of CATEGORY_ICONS, checked at import; no constraint so the list can grow without a migration. */
    icon: text("icon").$type<CategoryIcon>(),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    /** Shown in navigation only once it has content. */
    active: boolean("active").notNull().default(true),
    featured: boolean("featured").notNull().default(false),
    /** A top-level section of the navigation; it has no parent. */
    section: boolean("section").notNull().default(false),
    /** A section's place among the sections, first 0; 0 for any other Category. */
    position: integer("position").notNull().default(0),
    /** The saved Advisory filter of an `advisory-filter` Category. */
    filter: jsonb("filter").$type<AdvisoryFilter>(),
    /** Official https links, `{ label, url }`, for any kind. */
    links: jsonb("links").$type<CategoryLink[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  () => [
    check(
      "categories_watch_all_check",
      sql.raw(`watch_all <@ ARRAY[${WATCH_ALL_KINDS.map((k) => `'${k}'`).join(", ")}]::text[]`),
    ),
    check("categories_kind_check", oneOf("kind", CATEGORY_KINDS)),
    // Watch-all is for products Categories, and a filter for advisory-filter ones.
    check("categories_watch_all_kind_check", sql`kind = 'products' OR watch_all = '{}'`),
    check("categories_filter_kind_check", sql`kind = 'advisory-filter' OR filter IS NULL`),
  ],
);

/** The Category tree: a child may have several parents, each with its place among siblings. */
export const categoryParents = pgTable(
  "category_parents",
  {
    childId: integer("child_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    parentId: integer("parent_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.childId, t.parentId] }),
    index("category_parents_parent_idx").on(t.parentId),
    check("category_parents_not_self_check", sql`child_id <> parent_id`),
  ],
);

/** "See also" links between Categories. */
export const categoryRelated = pgTable(
  "category_related",
  {
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    relatedId: integer("related_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.categoryId, t.relatedId] }),
    check("category_related_not_self_check", sql`category_id <> related_id`),
  ],
);

/** A curated company or project that makes Products. Text from the Catalog only. */
export const vendors = pgTable("vendors", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  slug: text("slug").notNull().unique(),
  /** Unique like a Category's, so an export always loads back. */
  name: text("name").notNull().unique(),
  description: text("description"),
  /** https only, checked at import. */
  website: text("website"),
  securityUrl: text("security_url"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * A Vendor's names in CPEs and CVE records, as written. They find missing
 * Products (`catalog:gaps`), never match Advisories.
 */
export const vendorNames = pgTable(
  "vendor_names",
  {
    vendorId: integer("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: VENDOR_NAME_KINDS }).notNull(),
    value: text("value").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.vendorId, t.kind, t.value] }),
    check("vendor_names_kind_check", oneOf("kind", VENDOR_NAME_KINDS)),
    // One outside name belongs to one Vendor.
    uniqueIndex("vendor_names_kind_value_uq").on(t.kind, t.value),
  ],
);

export const products = pgTable(
  "products",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    /** At most one Vendor; none until a Catalog file gives one. */
    vendorId: integer("vendor_id").references(() => vendors.id, { onDelete: "set null" }),
    /** Our own text and the official https website, from the Catalog only. */
    description: text("description"),
    website: text("website"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("products_vendor_idx").on(t.vendorId)],
);

/** Many-to-many: a Product sits in any number of Categories. */
export const productCategories = pgTable(
  "product_categories",
  {
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.categoryId] }),
    index("product_categories_category_idx").on(t.categoryId),
  ],
);

export const identifiers = pgTable(
  "identifiers",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: IDENTIFIER_KINDS }).notNull(),
    /** Canonical lookup key from `identifierKey()` in @sti/core. */
    value: text("value").notNull(),
    /** The Identifier as written, e.g. { ecosystem, name } or { vendor, product }. */
    data: jsonb("data").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("identifiers_kind_check", oneOf("kind", IDENTIFIER_KINDS)),
    // Also serves lookups by product_id, its leading column.
    uniqueIndex("identifiers_product_kind_value_uq").on(t.productId, t.kind, t.value),
    // An exact or name Identifier names one Product only; keywords may be shared.
    uniqueIndex("identifiers_kind_value_uq").on(t.kind, t.value).where(sql`kind <> 'keyword'`),
  ],
);

/** RSS/Atom feeds; each belongs to exactly one Product. */
export const productFeeds = pgTable(
  "product_feeds",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull().unique(),
    /** Our own name for who publishes it, and its kind; null until the Catalog says. */
    publisher: text("publisher"),
    publisherKind: text("publisher_kind", { enum: PUBLISHER_KINDS }),
    /** The feed's terms as read; null means the conservative feed default. */
    terms: jsonb("terms").$type<CatalogFeedTerms>(),
    createdAt: createdAt(),
  },
  (t) => [
    index("product_feeds_product_idx").on(t.productId),
    check(
      "product_feeds_publisher_kind_check",
      sql`publisher_kind IS NULL OR ${oneOf("publisher_kind", PUBLISHER_KINDS)}`,
    ),
  ],
);

/**
 * RSS/Atom feeds a Category owns. One URL may serve several
 * Categories and is still one Source; never a Product's feed as well.
 */
export const categoryFeeds = pgTable(
  "category_feeds",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** `feedSourceId(url)`, so a Category reaches its Bulletins by a join. */
    sourceId: text("source_id").notNull(),
    publisher: text("publisher").notNull(),
    publisherKind: text("publisher_kind", { enum: PUBLISHER_KINDS }).notNull(),
    /** The feed's terms as read; null means the conservative feed default. */
    terms: jsonb("terms").$type<CatalogFeedTerms>(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("category_feeds_category_url_uq").on(t.categoryId, t.url),
    index("category_feeds_source_idx").on(t.sourceId),
    check("category_feeds_publisher_kind_check", oneOf("publisher_kind", PUBLISHER_KINDS)),
  ],
);

// ---------------------------------------------------------------- Fetching

/** One outside provider of data, e.g. "osv" or "feed:<url>". */
export const sources = pgTable(
  "sources",
  {
    id: text("id").primaryKey(),
    route: text("route", { enum: ROUTES }).notNull(),
    createdAt: createdAt(),
  },
  () => [check("sources_route_check", oneOf("route", ROUTES))],
);

/** Where each Source's last successful Sync stopped, plus health. */
export const syncCursors = pgTable(
  "sync_cursors",
  {
    sourceId: text("source_id")
      .primaryKey()
      .references(() => sources.id, { onDelete: "cascade" }),
    cursor: jsonb("cursor"),
    etag: text("etag"),
    lastModified: text("last_modified"),
    /** Health after the last attempt; null until the first Sync (Coverage, CONTEXT.md). */
    status: text("status", { enum: COVERAGE_STATUSES }),
    lastAttemptAt: tsz("last_attempt_at"),
    lastSuccessAt: tsz("last_success_at"),
    /** A short summary written by the runner, never a raw upstream message. */
    lastError: text("last_error"),
    /** When the current run of failures began; null while working. */
    failingSince: tsz("failing_since"),
    /** Sync lease: a run holds it until this time, so overlapping runs never double-sync. */
    lockedUntil: tsz("locked_until"),
    /** Random token of the run holding the lease, so only that run releases it. */
    lockToken: text("lock_token"),
    updatedAt: updatedAt(),
  },
  () => [
    check(
      "sync_cursors_status_check",
      sql`status IS NULL OR ${oneOf("status", COVERAGE_STATUSES)}`,
    ),
  ],
);

// ---------------------------------------------------------------- Intelligence

/**
 * The attack vector's letter (N, A, L or P) in a CVSS 2, 3 or 4 vector. Plain string functions:
 * the regular expression with a capture this replaced took 40 times as long, 20 s over every Advisory.
 */
export const attackVectorLetter = (cvssVector: SQLWrapper) =>
  sql`split_part(split_part('/' || ${cvssVector}, '/AV:', 2), '/', 1)`;

export const advisories = pgTable(
  "advisories",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** The ID shown: the CVE when there is one. */
    displayId: text("display_id").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    cvssScore: numeric("cvss_score", { precision: 3, scale: 1 }),
    cvssVersion: text("cvss_version"),
    /** The chosen score's vector. */
    cvssVector: text("cvss_vector"),
    severity: text("severity", { enum: SEVERITIES }).notNull().default("unscored"),
    /** Affected version ranges exactly as published. */
    affected: jsonb("affected").notNull().default(sql`'[]'::jsonb`),
    publishedAt: tsz("published_at"),
    modifiedAt: tsz("modified_at"),
    firstSeenAt: tsz("first_seen_at").notNull().defaultNow(),
    /** Set only from CISA KEV. */
    exploitedAt: tsz("exploited_at"),
    /** KEV's `knownRansomwareCampaignUse`: true "Known", false "Unknown", null when not Exploited. */
    kevRansomwareUse: boolean("kev_ransomware_use"),
    /** Some merged reference is typed Exploit. */
    hasExploitReference: boolean("has_exploit_reference").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("advisories_severity_check", oneOf("severity", SEVERITIES)),
    check("advisories_cvss_range_check", sql`cvss_score IS NULL OR cvss_score BETWEEN 0 AND 10`),
    // "Newest" means published date; the ID breaks ties for cursor pages.
    index("advisories_published_id_idx").on(t.publishedAt.desc().nullsLast(), t.id.desc()),
    index("advisories_score_id_idx").on(t.cvssScore.desc().nullsLast(), t.id.desc()),
    // The list's severity counts, each Product's and Vendor's counts, a filter Category's count
    // and the Fix this first ranking read only these columns of very many Advisories: this index
    // answers them without reading the much larger table.
    index("advisories_counted_idx").on(
      t.id,
      t.severity,
      t.exploitedAt,
      t.publishedAt,
      t.cvssScore,
      t.hasExploitReference,
      t.cvssVector,
    ),
    // The Newly Exploited stat tile counts by KEV date; few Advisories have one.
    index("advisories_exploited_at_idx").on(t.exploitedAt).where(sql`exploited_at IS NOT NULL`),
    // Full-text search over the title and description. Queries must repeat this expression.
    index("advisories_text_search_idx").using(
      "gin",
      sql`to_tsvector('english', ${t.title} || ' ' || ${t.description})`,
    ),
    // One index per Advisory-filter field; the compiler repeats these expressions.
    index("advisories_severity_idx").on(t.severity),
    index("advisories_ransomware_idx").on(t.id).where(sql`kev_ransomware_use`),
    index("advisories_exploit_reference_idx").on(t.id).where(sql`has_exploit_reference`),
    index("advisories_attack_vector_idx").on(attackVectorLetter(t.cvssVector)),
    index("advisories_affected_idx").using("gin", sql`${t.affected} jsonb_path_ops`),
  ],
);

/** The CWEs an Advisory is classified under, with the Sources that gave each. */
export const advisoryWeaknesses = pgTable(
  "advisory_weaknesses",
  {
    advisoryId: integer("advisory_id")
      .notNull()
      .references(() => advisories.id, { onDelete: "cascade" }),
    cweId: text("cwe_id").notNull(),
    /** Source IDs, sorted. */
    sources: jsonb("sources").notNull(),
    /** CISA's Vulnrichment gave it. */
    fromCisaAdp: boolean("from_cisa_adp").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.advisoryId, t.cweId] }),
    check("advisory_weaknesses_cwe_id_check", sql`cwe_id ~ '^CWE-[0-9]{1,7}$'`),
    // Weakness Categories filter by CWE.
    index("advisory_weaknesses_cwe_idx").on(t.cweId),
  ],
);

/** CISA's SSVC decision on an Advisory, from Vulnrichment. Never sets Exploited. */
export const advisorySsvc = pgTable(
  "advisory_ssvc",
  {
    advisoryId: integer("advisory_id")
      .primaryKey()
      .references(() => advisories.id, { onDelete: "cascade" }),
    exploitation: text("exploitation", { enum: SSVC_EXPLOITATION_VALUES }),
    automatable: boolean("automatable"),
    technicalImpact: text("technical_impact", { enum: SSVC_TECHNICAL_IMPACT_VALUES }),
    assessedAt: tsz("assessed_at"),
  },
  () => [
    check(
      "advisory_ssvc_exploitation_check",
      sql`exploitation IS NULL OR ${oneOf("exploitation", SSVC_EXPLOITATION_VALUES)}`,
    ),
    check(
      "advisory_ssvc_technical_impact_check",
      sql`technical_impact IS NULL OR ${oneOf("technical_impact", SSVC_TECHNICAL_IMPACT_VALUES)}`,
    ),
  ],
);

/**
 * The highest EPSS score among an Advisory's Aliases, so ranking and filtering
 * read one small table instead of looking a score up for every Advisory. Not a
 * column of `advisories`: scores change daily, and changing a row there rewrites
 * it in every index of that table. `refreshAdvisoryEpss` keeps it current.
 */
export const advisoryEpss = pgTable("advisory_epss", {
  advisoryId: integer("advisory_id")
    .primaryKey()
    .references(() => advisories.id, { onDelete: "cascade" }),
  score: doublePrecision("score").notNull(),
});

/** Every ID an Advisory is known by. An Alias names one Advisory. */
export const aliases = pgTable(
  "aliases",
  {
    alias: text("alias").primaryKey(),
    advisoryId: integer("advisory_id")
      .notNull()
      .references(() => advisories.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
  },
  (t) => [
    index("aliases_advisory_idx").on(t.advisoryId),
    // OSV's malicious-package reports, for the `maliciousPackage` filter.
    index("aliases_malicious_idx").on(t.advisoryId).where(sql`alias LIKE 'MAL-%'`),
  ],
);

/** One item exactly as a Source returned it, kept raw so merges can be rebuilt. */
export const sourceRecords = pgTable(
  "source_records",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    payload: jsonb("payload").notNull(),
    /** SHA-256 of the payload, to skip rewrites when nothing changed. */
    contentHash: text("content_hash").notNull(),
    advisoryId: integer("advisory_id").references(() => advisories.id, { onDelete: "set null" }),
    modifiedAt: tsz("modified_at"),
    fetchedAt: tsz("fetched_at").notNull().defaultNow(),
    /**
     * The record's own Aliases, in canonical form, as its reader last read
     * them, so a rebuild finds the records that share one without reading
     * every payload. Null until a rebuild has read it.
     */
    aliases: jsonb("aliases"),
    /** Stored or changed since a rebuild last merged it. */
    mergePending: boolean("merge_pending").notNull().default(true),
  },
  (t) => [
    uniqueIndex("source_records_source_external_uq").on(t.sourceId, t.externalId),
    // With the Source, so an Advisory list filtered by Source reads the index alone.
    index("source_records_advisory_source_idx").on(t.advisoryId, t.sourceId),
    // Without `fastupdate`, whose waiting list made each lookup of a rebuild 13 times slower.
    index("source_records_aliases_idx").using("gin", t.aliases).with({ fastupdate: false }),
    index("source_records_merge_pending_idx").on(t.id).where(sql`merge_pending`),
  ],
);

/**
 * What a Sync left out: a day not read (`gap`) or a record not
 * stored (`skipped-record`), kept so it can be queried and reloaded later.
 * Only the key (a day or the Source's record ID) and a short reason, never
 * record text. Seen again, a row only moves `last_seen_at`.
 */
export const sourceSkips = pgTable(
  "source_skips",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: SOURCE_SKIP_KINDS }).notNull(),
    key: text("key").notNull(),
    reason: text("reason").notNull(),
    firstSeenAt: tsz("first_seen_at").notNull().defaultNow(),
    lastSeenAt: tsz("last_seen_at").notNull().defaultNow(),
    /** Hidden from the Admin's queue until a Sync skips it again for another reason. */
    dismissedAt: tsz("dismissed_at"),
  },
  (t) => [
    uniqueIndex("source_skips_source_kind_key_uq").on(t.sourceId, t.kind, t.key),
    check("source_skips_kind_check", oneOf("kind", SOURCE_SKIP_KINDS)),
  ],
);

/** A Match: an Advisory affects a Product, at a tier. */
export const advisoryProducts = pgTable(
  "advisory_products",
  {
    advisoryId: integer("advisory_id")
      .notNull()
      .references(() => advisories.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    tier: text("tier", { enum: MATCH_TIERS }).notNull(),
    /** Which Identifier matched; kept null if that Identifier is later removed. */
    identifierId: integer("identifier_id").references(() => identifiers.id, {
      onDelete: "set null",
    }),
    matchedAt: tsz("matched_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.advisoryId, t.productId] }),
    check("advisory_products_tier_check", oneOf("tier", MATCH_TIERS)),
    index("advisory_products_product_idx").on(t.productId, t.tier),
  ],
);

/**
 * The Admin's verdict on a possible Match, kept across rebuilds and
 * read by the matcher: `rejected` drops the Match, `confirmed` keeps it at the
 * name tier. Keyed by display ID and slug, not row IDs, because a rebuild can
 * recreate an Advisory row with a new ID.
 */
export const matchDecisions = pgTable(
  "match_decisions",
  {
    advisoryDisplayId: text("advisory_display_id").notNull(),
    productSlug: text("product_slug").notNull(),
    decision: text("decision", { enum: MATCH_DECISIONS }).notNull(),
    decidedAt: tsz("decided_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.advisoryDisplayId, t.productSlug] }),
    check("match_decisions_decision_check", oneOf("decision", MATCH_DECISIONS)),
  ],
);

/**
 * The Admin's zero-day label on an Advisory: "Exploited before a
 * fix", only with a link to a vendor or CISA statement saying so. Keyed by
 * display ID, not row ID, so it survives rebuilds that recreate the row.
 * Nothing sets it automatically.
 */
export const zeroDayLabels = pgTable(
  "zero_day_labels",
  {
    advisoryDisplayId: text("advisory_display_id").primaryKey(),
    /** The statement that it was exploited before a fix existed; https only. */
    proofUrl: text("proof_url").notNull(),
    /** Who made the statement, e.g. the vendor or CISA. */
    statedBy: text("stated_by").notNull(),
    statedOn: date("stated_on", { mode: "string" }).notNull(),
    labelledAt: tsz("labelled_at").notNull().defaultNow(),
  },
  () => [check("zero_day_labels_proof_url_check", sql`proof_url LIKE 'https://%'`)],
);

/**
 * A merge the rebuild refused: Sources that would join two different CVE IDs into one
 * Advisory, flagged for the Admin instead. Rebuilt with
 * the Advisories: a row disappears once the Sources stop disagreeing.
 */
export const mergeConflicts = pgTable("merge_conflicts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  /** The CVE IDs, sorted, joined by spaces. */
  key: text("key").notNull().unique(),
  cveIds: jsonb("cve_ids").notNull(),
  /** Non-CVE Aliases that joined the CVEs; given to no Advisory. */
  sharedAliases: jsonb("shared_aliases").notNull(),
  /** `source_records.id` of every record involved. */
  sourceRecordIds: jsonb("source_record_ids").notNull(),
  /** Records kept out of every Advisory until the conflict is resolved. */
  heldBackSourceRecordIds: jsonb("held_back_source_record_ids").notNull(),
  firstDetectedAt: tsz("first_detected_at").notNull().defaultNow(),
  updatedAt: updatedAt(),
  /** Hidden from the Admin's queue until its records or CVE IDs change. */
  dismissedAt: tsz("dismissed_at"),
});

/**
 * The latest EPSS score of each CVE. Keyed by CVE ID, not by
 * Advisory, so a score waits for its Advisory. FIRST keeps the history.
 */
export const epssScores = pgTable(
  "epss_scores",
  {
    cveId: text("cve_id").primaryKey(),
    /** Probability of exploitation in the next 30 days, 0 to 1. */
    score: doublePrecision("score").notNull(),
    /** Share of scored CVEs at or below this score, 0 to 1. */
    percentile: doublePrecision("percentile").notNull(),
    /** The day the file this came from scores. */
    scoreDate: date("score_date", { mode: "string" }).notNull(),
    modelVersion: text("model_version").notNull(),
  },
  () => [
    check("epss_scores_range_check", sql`score BETWEEN 0 AND 1 AND percentile BETWEEN 0 AND 1`),
  ],
);

// ---------------------------------------------------------------- Lifecycle

/** `yes`, `no` or `YYYY-MM-DD`, or null when the Source does not track it. */
const endedOrDate = (column: string) =>
  sql.raw(`${column} IS NULL OR ${column} ~ '^(yes|no|[0-9]{4}-[0-9]{2}-[0-9]{2})$'`);

/**
 * A release cycle (branch) of a Product and its support dates,
 * rebuilt from the Source's records. `support_until` and `eol` say when active
 * support and all support end: a date, `yes` (ended) or `no` (not ended).
 */
export const productLifecycles = pgTable(
  "product_lifecycles",
  {
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    cycle: text("cycle").notNull(),
    releasedOn: date("released_on", { mode: "string" }),
    latestVersion: text("latest_version"),
    latestOn: date("latest_on", { mode: "string" }),
    supportUntil: text("support_until"),
    eol: text("eol"),
    lts: boolean("lts").notNull().default(false),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    observedAt: tsz("observed_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.cycle] }),
    check("product_lifecycles_support_until_check", endedOrDate("support_until")),
    check("product_lifecycles_eol_check", endedOrDate("eol")),
  ],
);

/** A published version with its date and link, only from Sources that state them. */
export const productReleases = pgTable(
  "product_releases",
  {
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    releasedOn: date("released_on", { mode: "string" }),
    url: text("url"),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.productId, t.version] })],
);

/** MITRE's CWE catalogue: each weakness's name and short description. */
export const cweEntries = pgTable(
  "cwe_entries",
  {
    /** `CWE-79`, as `advisory_weaknesses.cwe_id` writes it. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** Plain text; empty when MITRE gives none. */
    description: text("description").notNull(),
    updatedAt: updatedAt(),
  },
  () => [check("cwe_entries_id_check", sql`id ~ '^CWE-[0-9]{1,7}$'`)],
);

/** MITRE's CAPEC catalogue, with the CWEs each attack pattern relates to. */
export const capecEntries = pgTable(
  "capec_entries",
  {
    /** `CAPEC-66`. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    /** Its related CWEs, sorted, e.g. `{CWE-89}`; the `capec` filter reaches Advisories through them. */
    cweIds: text("cwe_ids").array().notNull().default(sql`'{}'::text[]`),
    updatedAt: updatedAt(),
  },
  () => [check("capec_entries_id_check", sql`id ~ '^CAPEC-[0-9]{1,7}$'`)],
);

// ---------------------------------------------------------------- Threat intelligence

/**
 * A threat profile: an actor, malware family, tool, campaign or
 * technique as one Source describes it, rebuilt from that Source's records.
 * Never merged across Sources; `external_id` is the Source's own ID (an
 * ATT&CK ID such as `G0007`, a MISP cluster value's UUID).
 */
export const threatProfiles = pgTable(
  "threat_profiles",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: THREAT_PROFILE_KINDS }).notNull(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    /** Plain text with https Markdown links only; shown escaped. */
    description: text("description").notNull(),
    sourceModifiedAt: tsz("source_modified_at"),
  },
  (t) => [
    uniqueIndex("threat_profiles_source_external_uq").on(t.sourceId, t.externalId),
    index("threat_profiles_kind_name_idx").on(t.kind, t.name),
    check("threat_profiles_kind_check", oneOf("kind", THREAT_PROFILE_KINDS)),
  ],
);

/** The other names a Source gives a threat profile. */
export const threatProfileAliases = pgTable(
  "threat_profile_aliases",
  {
    profileId: integer("profile_id")
      .notNull()
      .references(() => threatProfiles.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.alias] })],
);

/**
 * A relation between two threat profiles, such as an actor that `uses` a
 * technique, with who says so: `reported` when the Source states it,
 * `assessed` for the Admin's own curated statement, with its reason.
 * An assessed row's `source_id` is the `from` profile's Source:
 * it says where the profile is filed, not that the Source states the relation.
 * Rebuilds replace only `reported` rows.
 */
export const threatRelations = pgTable(
  "threat_relations",
  {
    fromId: integer("from_id")
      .notNull()
      .references(() => threatProfiles.id, { onDelete: "cascade" }),
    toId: integer("to_id")
      .notNull()
      .references(() => threatProfiles.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    claim: text("claim", { enum: THREAT_RELATION_CLAIMS }).notNull(),
    /** The Admin's reason, plain text shown escaped; set exactly when `assessed`. */
    reason: text("reason"),
  },
  (t) => [
    primaryKey({ columns: [t.fromId, t.toId, t.type, t.sourceId, t.claim] }),
    index("threat_relations_to_idx").on(t.toId),
    check("threat_relations_claim_check", oneOf("claim", THREAT_RELATION_CLAIMS)),
    check("threat_relations_reason_check", sql`(claim = 'assessed') = (reason IS NOT NULL)`),
  ],
);

/** A post from a Product's or a Category's feed. Never has a severity. */
export const bulletins = pgTable(
  "bulletins",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** Null for a Category feed's Bulletin: its Categories reach it through `category_feeds`. */
    productId: integer("product_id").references(() => products.id, { onDelete: "cascade" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    /** The feed item's guid or link. */
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    /** Plain text only; feed HTML is stripped before storing. */
    summary: text("summary").notNull().default(""),
    publishedAt: tsz("published_at"),
    firstSeenAt: tsz("first_seen_at").notNull().defaultNow(),
    /** The CVE, GHSA and PKSA IDs its title and summary name, so an Advisory gathers its news. */
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    /** `newsLinkKey(url)`: one item published by several feeds is shown once; "" for no link. */
    linkKey: text("link_key").notNull().default(""),
  },
  (t) => [
    uniqueIndex("bulletins_source_external_uq").on(t.sourceId, t.externalId),
    index("bulletins_aliases_idx").using("gin", t.aliases),
    index("bulletins_link_key_idx").on(t.linkKey),
    index("bulletins_product_published_idx").on(t.productId, t.publishedAt.desc().nullsLast()),
    index("bulletins_source_published_idx").on(t.sourceId, t.publishedAt.desc().nullsLast()),
    // The search's words in a title. Queries must repeat this expression.
    index("bulletins_title_search_idx").using("gin", sql`to_tsvector('english', ${t.title})`),
  ],
);

/**
 * The Admin's decision on a threat profile mentioned by an Advisory or a
 * Bulletin: only `confirmed` links show on the profile page, and a
 * decided mention leaves the review queue. The Advisory is keyed by its
 * display ID, which survives rebuilds (as in `match_decisions`); profiles and
 * Bulletins keep their row IDs across Syncs.
 */
export const threatProfileLinks = pgTable(
  "threat_profile_links",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    profileId: integer("profile_id")
      .notNull()
      .references(() => threatProfiles.id, { onDelete: "cascade" }),
    advisoryDisplayId: text("advisory_display_id"),
    bulletinId: integer("bulletin_id").references(() => bulletins.id, { onDelete: "cascade" }),
    decision: text("decision", { enum: MATCH_DECISIONS }).notNull(),
    decidedAt: tsz("decided_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("threat_profile_links_advisory_uq").on(t.profileId, t.advisoryDisplayId),
    uniqueIndex("threat_profile_links_bulletin_uq").on(t.profileId, t.bulletinId),
    index("threat_profile_links_bulletin_idx").on(t.bulletinId),
    check("threat_profile_links_decision_check", oneOf("decision", MATCH_DECISIONS)),
    check(
      "threat_profile_links_target_check",
      sql`num_nonnulls(advisory_display_id, bulletin_id) = 1`,
    ),
  ],
);

/**
 * Signed-in Admin sessions. The cookie holds a random ID; only its
 * SHA-256 is stored, so a copy of this table cannot sign anyone in. A session
 * ends after inactivity or a fixed lifetime, whichever comes first, and
 * logging out deletes its row.
 */
export const adminSessions = pgTable(
  "admin_sessions",
  {
    /** Hex SHA-256 of the cookie's session ID. */
    idHash: text("id_hash").primaryKey(),
    /** Sent back in the `x-csrf-token` header on every state-changing Admin request. */
    csrfToken: text("csrf_token").notNull(),
    createdAt: createdAt(),
    lastSeenAt: tsz("last_seen_at").notNull().defaultNow(),
  },
  () => [check("admin_sessions_id_hash_check", sql`id_hash ~ '^[0-9a-f]{64}$'`)],
);

/**
 * Every Admin write: what was done, to what, and the values before
 * and after. Never personal data, keys, session IDs or upstream text.
 */
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: tsz("at").notNull().defaultNow(),
    /** E.g. `match.decide` or `source.sync`. */
    action: text("action").notNull(),
    /** What it acted on, e.g. a Source ID or `CVE-2026-1 page-builders`. */
    target: text("target").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
  },
  // Newest first with the ID as tie-break, so every page of the log is stable.
  (t) => [index("admin_audit_at_id_idx").on(t.at.desc(), t.id.desc())],
);

/**
 * Every Admin sign-in attempt, sign-out and ended session, so the
 * Admin can see who tried to sign in. Holds the client's IP and browser
 * details (personal data, deleted after `ADMIN_SIGN_IN_KEEP_DAYS`), never the
 * attempted password, a cookie, the CSRF token or the raw session ID.
 */
export const adminSignIn = pgTable(
  "admin_sign_in",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: tsz("at").notNull().defaultNow(),
    /** `login-success`, `login-failure`, `login-blocked`, `logout` or `session-ended`. */
    event: text("event").notNull(),
    /** Null for a session the cleanup ended, which has no request. */
    ip: text("ip"),
    userAgent: text("user_agent"),
    acceptLanguage: text("accept_language"),
    /** `CF-IPCountry` and `CF-Ray`, only behind the trusted proxy. */
    country: text("country"),
    cfRay: text("cf_ray"),
    method: text("method"),
    path: text("path"),
    /** The first 12 hex digits of the session ID's SHA-256, to link a session's rows. */
    sessionRef: text("session_ref"),
    /** Failed attempts counted in the lockout window, for failures and blocks. */
    failureCount: integer("failure_count"),
  },
  (t) => [index("admin_sign_in_at_id_idx").on(t.at.desc(), t.id.desc())],
);

/**
 * A Visitor's Suggestion, waiting for the Admin until
 * `decision` is set. Only what the form asks for: never an IP address, email
 * or anything else about who sent it.
 */
export const suggestions = pgTable(
  "suggestions",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** `product`, `identifier`, `feed` or `correction`. */
    kind: text("kind").notNull(),
    productName: text("product_name").notNull(),
    /** The tracked Product an Identifier, feed or correction is for. */
    productSlug: text("product_slug"),
    details: text("details").notNull(),
    suggestedAt: tsz("suggested_at").notNull().defaultNow(),
    /** Null while waiting, then `accepted` or `rejected`. */
    decision: text("decision"),
    decidedAt: tsz("decided_at"),
  },
  (t) => [
    check("suggestions_kind_check", sql`kind IN ('product', 'identifier', 'feed', 'correction')`),
    check("suggestions_decision_check", sql`decision IN ('accepted', 'rejected')`),
    index("suggestions_waiting_idx").on(t.suggestedAt).where(sql`decision IS NULL`),
  ],
);

// ---------------------------------------------------------------- Operations

/**
 * Rate-limit counters shared by every server instance: the public
 * API's per-IP limit, the Admin login lockout and the Sync now limits. One row
 * per key and fixed window. The migration makes it UNLOGGED: losing the counts
 * on a database crash is acceptable, and skipping the WAL keeps each hit cheap.
 */
export const rateLimits = pgTable("rate_limits", {
  /** What is counted, e.g. `api:203.0.113.7` or `sync-now-source:nvd`. Never stored past its window. */
  key: text("key").primaryKey(),
  /** When the current window ends, in epoch milliseconds. */
  windowEndsAt: bigint("window_ends_at", { mode: "number" }).notNull(),
  count: integer("count").notNull(),
});

// ---------------------------------------------------------------- Site identity

/**
 * The version of the merge and match code that last marked every Source Record
 * pending: one row. A start with the same code merges only what changed.
 */
export const mergeCodeState = pgTable(
  "merge_code_state",
  {
    id: integer("id").primaryKey().default(1),
    version: text("version").notNull(),
  },
  () => [check("merge_code_state_one_row_check", sql`id = 1`)],
);

/**
 * The Admin's site name and logo: one row, id 1, or none. A null column means
 * the default; SITE_NAME and SITE_LOGO_PATH win over both.
 */
export const siteSettings = pgTable(
  "site_settings",
  {
    id: integer("id").primaryKey().default(1),
    name: text("name"),
    /** The logo file, base64. */
    logo: text("logo"),
    logoType: text("logo_type"),
    updatedAt: tsz("updated_at").notNull().defaultNow(),
  },
  () => [
    check("site_settings_one_row_check", sql`id = 1`),
    check("site_settings_logo_type_check", sql`(logo IS NULL) = (logo_type IS NULL)`),
    check(
      "site_settings_logo_type_known_check",
      sql`logo_type IS NULL OR ${oneOf("logo_type", LOGO_TYPES)}`,
    ),
  ],
);
