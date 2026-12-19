import {
  type AdvisoryDraftReader,
  cisaKevAdvisoryDraftReader,
  cveListAdvisoryDraftReader,
  githubAdvisoriesAdvisoryDraftReader,
  nvdAdvisoryDraftReader,
  osvAdvisoryDraftReader,
} from "@sti/core";

/**
 * Trimmed real-shaped records in `records/` (CVE List, NVD, GitHub, OSV and
 * CISA KEV), and the readers that read them: the real adapters' readers from
 * `@sti/core`, so the rebuild tests run end to end with them (ADR-0026).
 */

const FIXTURE_DIR = `${import.meta.dir}/records`;

/** Reads one fixture record from `records/`. */
export async function readAdvisoryFixture(name: string): Promise<unknown> {
  return Bun.file(`${FIXTURE_DIR}/${name}`).json();
}

export const fixtureCveListReader = cveListAdvisoryDraftReader;
export const fixtureNvdReader = nvdAdvisoryDraftReader;
export const fixtureGithubAdvisoriesReader = githubAdvisoriesAdvisoryDraftReader;
export const fixtureOsvReader = osvAdvisoryDraftReader;
export const fixtureCisaKevReader = cisaKevAdvisoryDraftReader;

export const fixtureAdvisoryDraftReaders: readonly AdvisoryDraftReader[] = [
  fixtureCveListReader,
  fixtureNvdReader,
  fixtureGithubAdvisoriesReader,
  fixtureOsvReader,
  fixtureCisaKevReader,
];
