import { z } from "zod";
import { SEVERITIES } from "../domain/advisory.ts";
import { isoDateTime } from "./api-fields.ts";

/** Advisories counted by severity. */
const bySeveritySchema = z.record(z.enum(SEVERITIES), z.number().int().nonnegative());

/**
 * `GET /api/ecosystems`: every package ecosystem the stored Advisories name,
 * in OSV's spelling, with how many Advisories name a package in it. An
 * ecosystem's Advisories are `GET /api/advisories?ecosystem=<name>`.
 */
export const ecosystemListResponseSchema = z.object({
  items: z.array(
    z.object({
      /** OSV's spelling, e.g. `npm`, `PyPI`, `crates.io`. */
      name: z.string(),
      advisoryCount: z.number().int().nonnegative(),
      /** How many of them are Exploited (in CISA KEV). */
      exploitedCount: z.number().int().nonnegative(),
      /** How many distinct packages the Advisories name. */
      packageCount: z.number().int().nonnegative(),
      bySeverity: bySeveritySchema,
      /** The newest Advisory's published date (first seen when none is published). */
      newestAt: isoDateTime.nullable(),
    }),
  ),
});
export type EcosystemListResponse = z.output<typeof ecosystemListResponseSchema>;

/**
 * `GET /api/ecosystems/:name/packages`: the packages its Advisories name, the
 * newest Advisory first, at most `ECOSYSTEM_PACKAGES_SHOWN`. A package's
 * Advisories are `GET /api/advisories?ecosystem=<name>&package=<package>`.
 */
export const ecosystemPackagesResponseSchema = z.object({
  items: z.array(
    z.object({
      /** The package name as the Advisories spell it. */
      name: z.string(),
      advisoryCount: z.number().int().nonnegative(),
      bySeverity: bySeveritySchema,
      newestAt: isoDateTime.nullable(),
    }),
  ),
  /** Every package the ecosystem's Advisories name, also those past the cap. */
  total: z.number().int().nonnegative(),
});
export type EcosystemPackagesResponse = z.output<typeof ecosystemPackagesResponseSchema>;

/** The most packages one answer lists: npm alone names tens of thousands. */
export const ECOSYSTEM_PACKAGES_SHOWN = 500;
