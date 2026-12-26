import { z } from "zod";
import { advisoryFilterSchema } from "../category/advisory-filter.ts";
import {
  CATEGORY_ICONS,
  CATEGORY_KINDS,
  type CatalogFeedTerms,
  PUBLISHER_KINDS,
  WATCH_ALL_KINDS,
} from "../domain/catalog.ts";
import type { Identifier } from "../domain/identifier.ts";
import { normaliseName } from "../domain/identifier.ts";
import { checkPublicHttpsUrl } from "../security/check-public-url.ts";
import {
  TERMS_COMMERCIAL,
  TERMS_DISPLAY,
  TERMS_LOGOS,
  TERMS_REDISTRIBUTE,
  TERMS_REVIEW,
  TERMS_STORE,
} from "../sources/source-terms.ts";

/**
 * Zod schemas for catalog seed files (catalog/README.md). The file is
 * untrusted input: unknown keys are errors, so a typo never silently drops data.
 */

const text = (max: number) => z.string().trim().min(1, "must not be empty").max(max);

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be lowercase letters, digits and single hyphens")
  .max(100);

const wordpressSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "must be a WordPress.org slug such as 'elementor'")
  .max(200);

const ENDOFLIFE_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const nameForCve = text(200).refine((v) => normaliseName(v) !== "", {
  message: "must contain letters or digits",
});

/** One schema per Identifier kind. Each yields one or more Identifiers. */
const identifierValueSchemas = {
  package: z
    .strictObject({ ecosystem: text(50), name: text(300) })
    .transform((v): Identifier[] => [{ kind: "package", ecosystem: v.ecosystem, name: v.name }]),
  cpe: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^cpe:2\.3:[aho](:[^:\s]+){2,11}$/,
      "must be a CPE 2.3 prefix with at least part, vendor and product, e.g. cpe:2.3:a:php:php",
    )
    .transform((cpe): Identifier[] => [{ kind: "cpe", cpe }]),
  "wordpress-plugin": wordpressSlug.transform((s): Identifier[] => [
    { kind: "wordpress-plugin", slug: s },
  ]),
  "wordpress-theme": wordpressSlug.transform((s): Identifier[] => [
    { kind: "wordpress-theme", slug: s },
  ]),
  "github-repo": z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/, "must be 'owner/repository'")
    .transform((repo): Identifier[] => [{ kind: "github-repo", repo }]),
  "cve-name": z
    .strictObject({ vendor: nameForCve, product: nameForCve })
    .transform((v): Identifier[] => [{ kind: "cve-name", vendor: v.vendor, product: v.product }]),
  "endoflife-date": z
    .string()
    .trim()
    .toLowerCase()
    .regex(ENDOFLIFE_NAME_PATTERN, "must be a product name on endoflife.date such as 'nodejs'")
    .max(100)
    .transform((product): Identifier[] => [{ kind: "endoflife-date", product }]),
  keywords: z
    .array(
      text(100).refine((v) => normaliseName(v) !== "", {
        message: "must contain letters or digits",
      }),
    )
    .min(1, "must list at least one keyword")
    .transform((list): Identifier[] => list.map((keyword) => ({ kind: "keyword", keyword }))),
} as const;

type IdentifierEntryKey = keyof typeof identifierValueSchemas;
const IDENTIFIER_ENTRY_KEYS = Object.keys(identifierValueSchemas) as IdentifierEntryKey[];

function isEntryKey(key: string): key is IdentifierEntryKey {
  return Object.hasOwn(identifierValueSchemas, key);
}

/** An Identifier entry is a map with exactly one key, the kind: `- cpe: "cpe:2.3:a:php:php"`. */
const identifierEntry = z
  .record(z.string(), z.unknown(), { error: "must be a map such as `cpe: ...`" })
  .transform((entry, ctx): Identifier[] => {
    const keys = Object.keys(entry);
    const [kind] = keys;
    if (keys.length !== 1 || kind === undefined) {
      ctx.addIssue({
        code: "custom",
        message: `must have exactly one kind, found ${keys.length === 0 ? "none" : keys.join(", ")}`,
      });
      return z.NEVER;
    }
    if (!isEntryKey(kind)) {
      ctx.addIssue({
        code: "custom",
        path: [kind],
        message: `unknown Identifier kind; expected one of ${IDENTIFIER_ENTRY_KEYS.join(", ")}`,
      });
      return z.NEVER;
    }
    const result = identifierValueSchemas[kind].safeParse(entry[kind]);
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({ code: "custom", path: [kind, ...issue.path], message: issue.message });
      }
      return z.NEVER;
    }
    return result.data;
  });

const httpsUrl = (what: string) =>
  z.string().superRefine((value, ctx) => {
    const check = checkPublicHttpsUrl(value);
    if (!check.ok) ctx.addIssue({ code: "custom", message: `${what} ${check.reason}` });
  });

/**
 * `watch-all: [wordpress-plugin]` keeps every plugin Wordfence knows about,
 * not only the Catalog's slugs. Only these kinds can be watched in
 * full: a Source must list every item of the kind for it to mean anything.
 */
const watchAll = z
  .array(
    z.enum(WATCH_ALL_KINDS, {
      error: `must be one of ${WATCH_ALL_KINDS.join(", ")}: only these kinds can be watched in full`,
    }),
  )
  .default([])
  .transform((kinds) => [...new Set(kinds)].sort());

/** A parent Category by name, and the place among its children. */
const parentEntry = z.strictObject({
  name: text(100),
  position: z.number().int().min(0).max(10_000).default(0),
});

/** A feed's terms as read on `terms-url`; left out, the feed shows title and link only. */
const feedTermsEntry = z
  .strictObject({
    "terms-url": httpsUrl("terms URL"),
    credit: text(500),
    store: z.enum(TERMS_STORE),
    display: z.enum(TERMS_DISPLAY),
    redistribute: z.enum(TERMS_REDISTRIBUTE),
    commercial: z.enum(TERMS_COMMERCIAL),
    logos: z.enum(TERMS_LOGOS),
    "reviewed-at": z.iso.date(),
    review: z.enum(TERMS_REVIEW),
    caveats: z.string().trim().max(1_000).default(""),
    /** A licence that asks for a link to it, such as the UK's Open Government Licence. */
    licence: text(100).optional(),
    "licence-url": httpsUrl("licence URL").optional(),
  })
  .transform(
    (t): CatalogFeedTerms => ({
      termsUrl: t["terms-url"],
      credit: t.credit,
      store: t.store,
      display: t.display,
      redistribute: t.redistribute,
      commercial: t.commercial,
      logos: t.logos,
      reviewedAt: t["reviewed-at"],
      review: t.review,
      caveats: t.caveats,
      ...(t.licence !== undefined ? { licence: t.licence } : {}),
      ...(t["licence-url"] !== undefined ? { licenceUrl: t["licence-url"] } : {}),
    }),
  );

/** A feed a Category owns: the publisher and its kind come from us, not the feed. */
const categoryFeedEntry = z.strictObject({
  url: httpsUrl("feed URL"),
  publisher: text(100),
  "publisher-kind": z.enum(PUBLISHER_KINDS),
  terms: feedTermsEntry.optional(),
});

export const categoryEntrySchema = z.strictObject({
  name: text(100),
  slug: slug.optional(),
  "watch-all": watchAll,
  kind: z.enum(CATEGORY_KINDS).default("products"),
  /** Left out, `parents` or `related`: the import keeps those already in the database. */
  parents: z.array(parentEntry).max(10).optional(),
  related: z.array(text(100)).max(50).optional(),
  description: text(5_000).optional(),
  icon: z.enum(CATEGORY_ICONS, { error: "must be one of the icons the site bundles" }).optional(),
  "seo-title": text(100).optional(),
  "seo-description": text(300).optional(),
  /** Left out: active once it has content. True on an empty Category is refused at import. */
  active: z.boolean().optional(),
  featured: z.boolean().default(false),
  section: z.boolean().default(false),
  /** A section's place among the sections; left out, its place in the file. */
  position: z.number().int().min(0).max(10_000).optional(),
  /** The closed Advisory filter; unknown fields are refused. */
  filter: advisoryFilterSchema.optional(),
  links: z
    .array(z.strictObject({ label: text(200), url: httpsUrl("link URL") }))
    .max(100)
    .default([]),
  feeds: z.array(categoryFeedEntry).max(50).default([]),
});

export const productEntrySchema = z.strictObject({
  name: text(100),
  slug: slug.optional(),
  categories: z.array(text(100)).default([]),
  identifiers: z
    .array(identifierEntry)
    .default([])
    .transform((lists) => lists.flat()),
  /** A URL, or the URL with its publisher, kind and terms. */
  feeds: z
    .array(
      z.union([
        httpsUrl("feed URL"),
        z.strictObject({
          url: httpsUrl("feed URL"),
          publisher: text(100).optional(),
          "publisher-kind": z.enum(PUBLISHER_KINDS).optional(),
          terms: feedTermsEntry.optional(),
        }),
      ]),
    )
    .default([]),
  /** The slug of its Vendor, from this file or already in the database. */
  vendor: slug.optional(),
  description: text(2_000).optional(),
  website: httpsUrl("website").optional(),
});

/** The vendor part of a CPE, such as `microsoft`: one CPE component, no wildcards. */
const cpeVendor = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[^:\s*?]+$/, "must be the vendor part of a CPE, such as 'microsoft'")
  .max(200);

export const vendorEntrySchema = z.strictObject({
  name: text(100),
  slug: slug.optional(),
  description: text(2_000).optional(),
  website: httpsUrl("website").optional(),
  "security-url": httpsUrl("security URL").optional(),
  /** Its names in CPEs and CVE records; they find missing Products, never match. */
  "cpe-vendors": z.array(cpeVendor).max(50).default([]),
  "cve-vendors": z.array(nameForCve).max(50).default([]),
});

export const catalogFileSchema = z.strictObject({
  vendors: z.array(vendorEntrySchema).default([]),
  categories: z.array(categoryEntrySchema).default([]),
  products: z.array(productEntrySchema).default([]),
});

export type CatalogFile = z.output<typeof catalogFileSchema>;
export type ProductEntry = z.output<typeof productEntrySchema>;
