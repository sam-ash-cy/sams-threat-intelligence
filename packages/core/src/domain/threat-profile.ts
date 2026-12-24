/**
 * Threat profiles (ADR-0052): reference pages for threat actors, malware
 * families, tools, campaigns and techniques, each from one Source. Profiles
 * from two Sources are never merged by name; they are linked only when a
 * Source says so (a MISP cluster citing an ATT&CK ID).
 */

export const THREAT_PROFILE_KINDS = ["actor", "malware", "tool", "campaign", "technique"] as const;
export type ThreatProfileKind = (typeof THREAT_PROFILE_KINDS)[number];

/**
 * `reported` when a Source states the relation; `assessed` only for the
 * Admin's own curated statements, written with a reason (G2).
 */
export const THREAT_RELATION_CLAIMS = ["reported", "assessed"] as const;
export type ThreatRelationClaim = (typeof THREAT_RELATION_CLAIMS)[number];

/** A relation type as stored: lower-case words joined by hyphens, e.g. `uses`, `attributed-to`. */
export const THREAT_RELATION_TYPE_PATTERN = /^[a-z]+(?:-[a-z]+){0,4}$/;

export const MAX_THREAT_NAME_CHARACTERS = 200;
export const MAX_THREAT_DESCRIPTION_CHARACTERS = 8000;
export const MAX_THREAT_ALIASES = 100;

/**
 * Upstream description text to the plain text we store (ADR-0052, ADR-0022):
 * ATT&CK's `(Citation: ...)` markers removed, Markdown links kept only when
 * they point to https (any other link keeps just its words), HTML tags and
 * control characters removed, paragraphs kept. Pages show it escaped.
 */
export function plainThreatDescription(text: string): string {
  const cleaned = text
    .toWellFormed()
    .replace(/\(Citation:[^)]{0,300}\)/g, "")
    .replace(/\[([^\]\n]{0,300})\]\(([^)\s]{0,2000})\)/g, (_all, words: string, url: string) =>
      url.startsWith("https://") ? `[${words}](${url})` : words,
    )
    .replace(/<\/?[a-zA-Z][^<>]{0,500}>/g, "")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it removes.
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cutText(cleaned, MAX_THREAT_DESCRIPTION_CHARACTERS);
}

/**
 * An upstream name or alias as stored: well-formed, without control
 * characters (a NUL would fail the whole Sync), spaces collapsed, cut to
 * `MAX_THREAT_NAME_CHARACTERS`.
 */
export function cleanThreatName(text: string): string {
  return cutText(
    text
      .toWellFormed()
      // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it removes.
      .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    MAX_THREAT_NAME_CHARACTERS,
  );
}

/**
 * Cuts text to at most `max` UTF-16 units, the unit zod's `.max` counts,
 * ending in "…", never splitting a surrogate pair.
 */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** A profile's other names: trimmed, without its own name or repeats (case ignored). */
export function otherThreatNames(name: string, names: readonly string[]): string[] {
  const seen = new Set([name.toLowerCase()]);
  const kept: string[] = [];
  for (const raw of names) {
    const alias = cleanThreatName(raw);
    if (alias === "" || seen.has(alias.toLowerCase())) continue;
    seen.add(alias.toLowerCase());
    kept.push(alias);
    if (kept.length === MAX_THREAT_ALIASES) break;
  }
  return kept;
}
