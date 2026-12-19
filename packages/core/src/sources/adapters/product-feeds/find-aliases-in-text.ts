import { parseAlias } from "../../../domain/advisory.ts";

/**
 * Finds the CVE, GHSA and PKSA IDs written in a Bulletin's text, so the
 * Bulletin can later be linked to the Advisories it mentions (ADR-0012).
 * Linking itself happens after merging (ADR-0007); this only reads the text.
 */

const ALIAS_PATTERN =
  /\b(CVE-\d{4}-\d{4,7}|GHSA(?:-[23456789cfghjmpqrvwx]{4}){3}|PKSA(?:-[0-9a-z]{4}){3})\b/gi;

/** At most this many: a post listing more is a digest, and the first ones are enough. */
export const MAX_ALIASES_PER_BULLETIN = 50;

/** Each Alias once, in canonical case, in the order they first appear. */
export function findAliasesInText(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(ALIAS_PATTERN)) {
    found.add(parseAlias(match[0]).id);
    if (found.size >= MAX_ALIASES_PER_BULLETIN) break;
  }
  return [...found];
}
