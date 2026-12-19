import type { Source } from "@sti/core";

/**
 * Every Source the schedule and `bun run sync` run. Empty until Wave 3 adds
 * the first adapters (OSV, NVD, GitHub Advisories, CISA KEV, feeds); the test
 * suite runs the pipeline with the made-up `exampleSource` from `@sti/testing`.
 */
export function registeredSources(): readonly Source[] {
  return [];
}
