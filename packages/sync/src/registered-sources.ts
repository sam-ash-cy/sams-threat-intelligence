import { cisaKevSource, githubAdvisoriesSource, nvdSource, type Source } from "@sti/core";

/**
 * Every Source the schedule and `bun run sync` run. The adapters live in
 * `@sti/core` (`src/sources/adapters/`); the test suite also runs the
 * pipeline with the made-up `exampleSource` from `@sti/testing`.
 */
export function registeredSources(): readonly Source[] {
  return [nvdSource, githubAdvisoriesSource, cisaKevSource];
}
