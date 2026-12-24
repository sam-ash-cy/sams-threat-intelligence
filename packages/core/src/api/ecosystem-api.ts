import { z } from "zod";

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
    }),
  ),
});
export type EcosystemListResponse = z.output<typeof ecosystemListResponseSchema>;
