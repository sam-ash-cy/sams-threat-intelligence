import { z } from "zod";

/**
 * Field schemas every API area shares. Responses send dates as
 * ISO 8601 strings: `schema.parse(json)` (or `.decode`) gives `Date`s back,
 * and the server's `schema.encode(value)` turns `Date`s into strings.
 */

/** An ISO 8601 date-time string on the wire, a `Date` in code. */
export const isoDateTime = z.codec(z.iso.datetime({ offset: true }), z.date(), {
  decode: (text) => new Date(text),
  encode: (date) => date.toISOString(),
});

/** A Product or Category slug, as `slugify` makes them. */
export const slugSchema = z
  .string()
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a slug");

/** A Source ID such as `nvd` or `feed:www.php.net/feed.atom`. */
export const sourceIdSchema = z
  .string()
  .max(500)
  .regex(/^[a-z0-9][a-z0-9:._/-]*$/i, "must be a Source ID");

/** An Advisory's display ID or any of its Aliases: CVE, GHSA, PKSA, OSV or Wordfence IDs. */
export const advisoryIdSchema = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/, "must be an Advisory ID");

/** A comma-separated list in a query string, e.g. `severity=critical,high`. */
export const commaList = <T extends z.ZodType<unknown, string>>(item: T, max: number) =>
  z
    .string()
    .max(max * 210)
    .transform((text) => [...new Set(text.split(",").filter((part) => part !== ""))])
    .pipe(z.array(item).min(1).max(max));

/** The most Products a Visitor can Follow, so the most one list is asked for. */
export const MAX_FOLLOWED_PRODUCTS = 5_000;

/** `true` or `false` in a query string. */
export const queryBoolean = z.stringbool();

/** How many items one page holds: 25 unless asked, so a page loads quickly. */
/** The most rows one page of a list may ask for. */
export const PAGE_LIMIT_MAX = 100;
export const pageLimitSchema = z.coerce.number().int().min(1).max(PAGE_LIMIT_MAX).default(25);

/** How many items to skip before the page starts: page N of `limit` items is `offset=(N-1)*limit`. */
export const pageOffsetSchema = z.coerce.number().int().min(0).max(1_000_000).optional();

/** A short, trimmed text to search for. */
export const searchTextSchema = z.string().trim().min(1).max(200);

/** A Product as a link: its slug and name. */
export const productLinkSchema = z.object({ slug: z.string(), name: z.string() });

/** A Category as a link: its slug and name. */
export const categoryLinkSchema = z.object({ slug: z.string(), name: z.string() });

/** A Catalog Identifier, e.g. `{ kind: "package", label: "package Packagist/laravel/framework" }`. */
export const identifierLabelSchema = z.object({ kind: z.string(), label: z.string() });

/** How to credit a Source. Written in our own code, never from Source data. */
export const sourceAttributionSchema = z.object({
  name: z.string(),
  homepage: z.string(),
  termsUrl: z.string(),
  notice: z.string().nullable(),
  licence: z.string().nullable(),
  /** The licence's page, when the licence asks for a link to it. */
  licenceUrl: z.string().nullable(),
});
export type SourceAttributionResponse = z.output<typeof sourceAttributionSchema>;
