import { z } from "zod";
import { WATCH_ALL_KINDS } from "../domain/catalog.ts";
import type { Identifier } from "../domain/identifier.ts";
import { normaliseName } from "../domain/identifier.ts";
import { checkPublicHttpsUrl } from "../security/check-public-url.ts";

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

const feedUrl = z.string().superRefine((value, ctx) => {
  const check = checkPublicHttpsUrl(value);
  if (!check.ok) ctx.addIssue({ code: "custom", message: `feed URL ${check.reason}` });
});

/**
 * `watch-all: [wordpress-plugin]` keeps every plugin Wordfence knows about,
 * not only the Catalog's slugs (ADR-0027). Only these kinds can be watched in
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

export const categoryEntrySchema = z.strictObject({
  name: text(100),
  slug: slug.optional(),
  "watch-all": watchAll,
});

export const productEntrySchema = z.strictObject({
  name: text(100),
  slug: slug.optional(),
  categories: z.array(text(100)).default([]),
  identifiers: z
    .array(identifierEntry)
    .default([])
    .transform((lists) => lists.flat()),
  feeds: z.array(feedUrl).default([]),
});

export const catalogFileSchema = z.strictObject({
  categories: z.array(categoryEntrySchema).default([]),
  products: z.array(productEntrySchema).default([]),
});

export type CatalogFile = z.output<typeof catalogFileSchema>;
export type ProductEntry = z.output<typeof productEntrySchema>;
