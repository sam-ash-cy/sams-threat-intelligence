import { z } from "zod";
import { THREAT_PROFILE_KINDS, THREAT_RELATION_CLAIMS } from "../domain/threat-profile.ts";
import { isoDateTime, sourceAttributionSchema, sourceIdSchema } from "./api-fields.ts";

/**
 * The threat profile routes, read-only reference data:
 *
 *   GET /api/threat-profiles?kind=actor               profiles by name, of one kind or all
 *   GET /api/threat-profiles/:sourceId/:externalId    one profile, its aliases and relations
 *
 * A profile is named by its Source and that Source's own ID (`mitre-attack`
 * and `G0007`), since profiles from two Sources are never merged.
 */

/** An ATT&CK ID or a MISP UUID. */
export const threatProfileExternalIdSchema = z
  .string()
  .max(100)
  .regex(/^[A-Za-z0-9][A-Za-z0-9.-]*$/, "must be a profile ID");

export const threatProfileListQuerySchema = z.object({
  kind: z.enum(THREAT_PROFILE_KINDS).optional(),
});
export type ThreatProfileListQuery = z.output<typeof threatProfileListQuerySchema>;

export const threatProfileLinkSchema = z.object({
  kind: z.enum(THREAT_PROFILE_KINDS),
  sourceId: z.string(),
  externalId: z.string(),
  name: z.string(),
});
export type ThreatProfileLink = z.output<typeof threatProfileLinkSchema>;

// shortcut: the whole list in one response (about 4,000 profiles in 2026); add a cursor if it grows past ~20,000.
export const threatProfileListResponseSchema = z.object({
  /** Each with its aliases, so the list can be filtered by them. */
  items: z.array(
    threatProfileLinkSchema.extend({
      aliases: z.array(z.string()),
      /** Advisories the Admin confirmed mention it. */
      advisoryCount: z.number().int().nonnegative(),
    }),
  ),
});
export type ThreatProfileListResponse = z.output<typeof threatProfileListResponseSchema>;

export const threatProfilePageResponseSchema = threatProfileLinkSchema.extend({
  /** Plain text whose only links are https Markdown links; shown escaped. */
  description: z.string(),
  /** The profile on the Source's own site, if it has a page per profile. */
  url: z.string().nullable(),
  aliases: z.array(z.string()),
  sourceModifiedAt: isoDateTime.nullable(),
  /** Our own credit for the Source. */
  attribution: sourceAttributionSchema.nullable(),
  relations: z.array(
    z.object({
      type: z.string(),
      /** `out`: this profile is the subject (it `uses` the other); `in`: the other is. */
      direction: z.enum(["out", "in"]),
      /** Who states it: `reported` by the Source, or `assessed` by the Admin. */
      claim: z.enum(THREAT_RELATION_CLAIMS),
      sourceId: sourceIdSchema,
      /** The Admin's reason, for an `assessed` relation only; plain text shown escaped. */
      reason: z.string().nullable(),
      profile: threatProfileLinkSchema,
    }),
  ),
  /** Advisories that mention this profile, linked once the Admin confirmed it. */
  advisories: z.array(z.object({ displayId: z.string(), title: z.string() })),
  /** Bulletins that mention this profile, linked once the Admin confirmed it. */
  bulletins: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      sourceId: sourceIdSchema,
      publishedAt: isoDateTime.nullable(),
    }),
  ),
});
export type ThreatProfilePageResponse = z.output<typeof threatProfilePageResponseSchema>;
