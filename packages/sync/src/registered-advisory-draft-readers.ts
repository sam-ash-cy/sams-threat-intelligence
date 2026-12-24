import {
  type AdvisoryDraftReader,
  cisaIcsCsafAdvisoryDraftReader,
  cisaKevAdvisoryDraftReader,
  cveListAdvisoryDraftReader,
  githubAdvisoriesAdvisoryDraftReader,
  msrcAdvisoryDraftReader,
  nvdAdvisoryDraftReader,
  osvAdvisoryDraftReader,
  siemensCsafAdvisoryDraftReader,
  wordfenceAdvisoryDraftReader,
} from "@sti/core";

/**
 * The Advisory draft reader of every Source whose records are Advisories
 * (ADR-0026). Each adapter exports one beside it in
 * `packages/core/src/sources/adapters/`; add it here when its Source is added
 * to `registeredSources`. A Source with no reader (a feed of Bulletins, say)
 * never contributes to an Advisory.
 *
 * The `origin` is set in each reader, in our own code, never from Source
 * data: it ranks the Source when Sources disagree, and only `kev` may mark an
 * Advisory Exploited (ADR-0007).
 */
export function registeredAdvisoryDraftReaders(): readonly AdvisoryDraftReader[] {
  return [
    cveListAdvisoryDraftReader,
    nvdAdvisoryDraftReader,
    githubAdvisoriesAdvisoryDraftReader,
    wordfenceAdvisoryDraftReader,
    osvAdvisoryDraftReader,
    cisaKevAdvisoryDraftReader,
    siemensCsafAdvisoryDraftReader,
    cisaIcsCsafAdvisoryDraftReader,
    msrcAdvisoryDraftReader,
  ];
}
