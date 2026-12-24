import {
  cisaIcsCsafSource,
  cisaKevSource,
  cveListSource,
  cweCapecSource,
  endoflifeDateSource,
  epssSource,
  githubAdvisoriesSource,
  mispGalaxySource,
  mitreAttackSource,
  msrcSource,
  nvdSource,
  osvSource,
  type Source,
  siemensCsafSource,
  wordfenceSource,
} from "@sti/core";

/**
 * Every fixed Source the schedule and `bun run sync` run. Feed Sources are
 * not listed here: there is one per feed in the Catalog, added by
 * `readSourcesToRun`. The adapters live in `@sti/core`
 * (`src/sources/adapters/`); the test suite also runs the pipeline with the
 * made-up `exampleSource` from `@sti/testing`.
 */
export function registeredSources(): readonly Source[] {
  return [
    nvdSource,
    githubAdvisoriesSource,
    cisaKevSource,
    wordfenceSource,
    cveListSource,
    osvSource,
    epssSource,
    endoflifeDateSource,
    cweCapecSource,
    siemensCsafSource,
    cisaIcsCsafSource,
    msrcSource,
    mitreAttackSource,
    mispGalaxySource,
  ];
}
