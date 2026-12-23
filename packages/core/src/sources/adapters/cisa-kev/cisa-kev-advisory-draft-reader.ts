import { z } from "zod";
import type { AdvisoryDraftReader } from "../../../merge/advisory-draft.ts";
import { CVE_ID_PATTERN, parseSourceDate } from "../read-source-fields.ts";
import { CISA_KEV_CATALOG_LIST_ID, CISA_KEV_SOURCE_ID } from "./cisa-kev-source.ts";

/**
 * Reads a stored KEV entry into an Advisory draft (ADR-0026). KEV is the only
 * origin that marks an Advisory Exploited (ADR-0007). The record that lists
 * the latest catalog's CVEs is not a vulnerability and gives null.
 */

const kevSchema = z.looseObject({
  cveID: z.string().regex(CVE_ID_PATTERN),
  vulnerabilityName: z.string().optional(),
  dateAdded: z.string(),
  shortDescription: z.string().optional(),
  knownRansomwareCampaignUse: z.string().optional().catch(undefined),
});

/** KEV writes "Known" or "Unknown"; anything else is no answer. */
function ransomwareUse(value: string | undefined): boolean | null {
  const text = value?.trim().toLowerCase();
  return text === "known" ? true : text === "unknown" ? false : null;
}

export const cisaKevAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: CISA_KEV_SOURCE_ID,
  origin: "kev",
  read({ externalId, payload }) {
    if (externalId === CISA_KEV_CATALOG_LIST_ID) return null;
    const kev = kevSchema.parse(payload);
    return {
      aliases: [kev.cveID],
      // KEV's name and text are last-resort fallbacks; the merge prefers every other Source.
      title: kev.vulnerabilityName ?? null,
      description: kev.shortDescription ?? null,
      scores: [],
      publishedAt: null,
      modifiedAt: null,
      exploitedAt: parseSourceDate(kev.dateAdded),
      affected: [],
      references: [],
      knownRansomwareUse: ransomwareUse(kev.knownRansomwareCampaignUse),
    };
  },
};
