import { type Alias, primaryAlias, type Severity, severityFromScore } from "../domain/advisory.ts";
import type { Identifier } from "../domain/identifier.ts";
import { identifierKey } from "../domain/identifier.ts";
import type { JsonValue } from "../sources/source.ts";
import type {
  AdvisoryOrigin,
  CvssScore,
  CvssVersion,
  SourcedAdvisoryDraft,
  SsvcDecision,
} from "./advisory-draft.ts";
import { type AdvisoryReference, mergeReferences } from "./advisory-reference.ts";
import {
  type DraftGroup,
  groupDraftsByAlias,
  type MergeConflict,
} from "./group-drafts-by-alias.ts";

/**
 * Merges Advisory drafts into Advisories (ADR-0007, ADR-0026). Pure: the same
 * drafts, in any order, always give the same Advisories, so rebuilding from
 * stored Source Records is safe to repeat.
 *
 * When Sources disagree:
 *
 * - **Severity:** a score filed in the CVE record itself first, then NVD's,
 *   then GitHub's, then Wordfence's, then OSV's, then any other. Within the
 *   first Source that has one, CVSS 4.0 beats 3.1, 3.0 and 2.0. The label is
 *   the score's standard band, or "unscored".
 * - **Title:** GitHub's summary, then Wordfence's title, then the first
 *   sentence of the description. With no description, any other title, then
 *   the display ID.
 * - **Description:** the CVE record's, then NVD's, GitHub's, OSV's,
 *   Wordfence's, any other, and CISA KEV's last.
 * - **Exploited:** only from CISA KEV: the earliest date it was added.
 * - **Published:** the earliest date any Source gives, CISA KEV aside (its
 *   date is when it was listed, not published). **Modified:** the latest.
 * - **First seen:** when the earliest of its Source Records was fetched.
 * - **References:** each URL once, typed Exploit, then Patch, then Advisory,
 *   then Other: the first of these any Source gives it (ADR-0033).
 * - **CVSS vector:** the chosen score's (ADR-0044).
 * - **Weaknesses:** every CWE any Source gives, each once, with the Sources
 *   that gave it (ADR-0044).
 * - **SSVC:** CISA's, from the CVE record. **Ransomware use:** from CISA KEV,
 *   only while it counts as Exploited.
 */

/** One CWE an Advisory is classified under, with who said so (ADR-0044). */
export interface MergedWeakness {
  readonly cweId: string;
  /** The Sources whose records gave it, each once, sorted. */
  readonly sources: readonly string[];
  /** True when CISA's Vulnrichment gave it (inside a CVE List record). */
  readonly fromCisaAdp: boolean;
}

export interface AffectedEntry {
  readonly sourceId: string;
  readonly identifier: Identifier;
  readonly versions: JsonValue | null;
}

export interface MergedAdvisory {
  /** The ID shown: the CVE when there is one (ADR-0007). */
  readonly displayId: string;
  readonly aliases: readonly Alias[];
  readonly title: string;
  readonly description: string;
  readonly cvssScore: number | null;
  readonly cvssVersion: CvssVersion | null;
  /** The chosen score's vector, so attack-vector filters work (ADR-0044). */
  readonly cvssVector: string | null;
  readonly severity: Severity;
  readonly publishedAt: Date | null;
  readonly modifiedAt: Date | null;
  readonly firstSeenAt: Date;
  readonly exploitedAt: Date | null;
  /** KEV's ransomware flag: true "Known", false "Unknown", null when not Exploited (ADR-0044). */
  readonly knownRansomwareUse: boolean | null;
  readonly weaknesses: readonly MergedWeakness[];
  /** CISA's SSVC decision, never a reason to set `exploitedAt` (ADR-0044). */
  readonly ssvc: SsvcDecision | null;
  /** Some http(s) reference is typed Exploit (ADR-0033, ADR-0047). */
  readonly hasExploitReference: boolean;
  /** Every affected Product and version range, per Source, exactly as published (ADR-0011). */
  readonly affected: readonly AffectedEntry[];
  /** Every reference link from every Source, each once, with its merged type. */
  readonly references: readonly AdvisoryReference[];
  /**
   * The reference links of the CVE record itself: from the CVE List and from
   * NVD, which republishes them. Only these name WordPress slugs for matching
   * (ADR-0005), so a background link in another Source never makes a Match.
   */
  readonly cveRecordReferences: readonly string[];
  /** The Source Records it was built from, for attribution (ADR-0014). */
  readonly sourceRecordIds: readonly number[];
  /** The Sources it was built from, each once, sorted. */
  readonly sourceIds: readonly string[];
}

export interface MergeResult {
  readonly advisories: readonly MergedAdvisory[];
  readonly conflicts: readonly MergeConflict[];
}

/** Lower is preferred. */
const SEVERITY_RANK: Record<AdvisoryOrigin, number | null> = {
  "cve-record": 0,
  nvd: 1,
  github: 2,
  wordfence: 3,
  osv: 4,
  other: 5,
  kev: null,
};

const DESCRIPTION_RANK: Record<AdvisoryOrigin, number> = {
  "cve-record": 0,
  nvd: 1,
  github: 2,
  osv: 3,
  wordfence: 4,
  other: 5,
  kev: 6,
};

const VERSION_RANK: Record<CvssVersion, number> = { "4.0": 0, "3.1": 1, "3.0": 2, "2.0": 3 };

export const MAX_TITLE_LENGTH = 300;

/** Collapses whitespace and control characters into single spaces. */
export function cleanText(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what we strip.
  return text.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, " ").trim();
}

/** Cuts to at most `max` characters, never inside a surrogate pair. */
function shorten(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars
    .slice(0, max - 1)
    .join("")
    .trimEnd()}…`;
}

/**
 * The first sentence of a description: up to the first ".", "!" or "?" that
 * is followed by a space and a capital letter or digit, or ends the text.
 * "8.1.29" or "e.g." mid-sentence do not end it.
 */
export function firstSentence(description: string): string {
  const text = cleanText(description);
  const match = /^(.+?[.!?])(?=\s+["'(\p{Lu}\d]|$)/su.exec(text);
  return shorten(match?.[1] ?? text, MAX_TITLE_LENGTH);
}

function byRank<T extends SourcedAdvisoryDraft>(
  drafts: readonly T[],
  rank: (origin: AdvisoryOrigin) => number | null,
): T[] {
  return drafts
    .filter((d) => rank(d.origin) !== null)
    .sort(
      (a, b) =>
        (rank(a.origin) as number) - (rank(b.origin) as number) ||
        a.sourceRecordId - b.sourceRecordId,
    );
}

export function chooseScore(drafts: readonly SourcedAdvisoryDraft[]): CvssScore | null {
  const candidates: { rank: number; recordId: number; score: CvssScore }[] = [];
  for (const d of drafts) {
    const originRank = SEVERITY_RANK[d.origin];
    if (originRank === null) continue;
    for (const score of d.draft.scores) {
      candidates.push({
        rank: score.fromCveRecord === true ? -1 : originRank,
        recordId: d.sourceRecordId,
        score,
      });
    }
  }
  candidates.sort(
    (a, b) =>
      a.rank - b.rank ||
      VERSION_RANK[a.score.version] - VERSION_RANK[b.score.version] ||
      a.recordId - b.recordId,
  );
  return candidates[0]?.score ?? null;
}

function chooseDescription(drafts: readonly SourcedAdvisoryDraft[]): string {
  for (const d of byRank(drafts, (o) => DESCRIPTION_RANK[o])) {
    const text = d.draft.description?.trim() ?? "";
    if (text !== "") return text;
  }
  return "";
}

function chooseTitle(
  drafts: readonly SourcedAdvisoryDraft[],
  description: string,
  displayId: string,
): string {
  const titleFrom = (origin: AdvisoryOrigin) =>
    drafts
      .filter((d) => d.origin === origin)
      .map((d) => cleanText(d.draft.title ?? ""))
      .find((t) => t !== "");
  const preferred = titleFrom("github") ?? titleFrom("wordfence");
  if (preferred !== undefined) return shorten(preferred, MAX_TITLE_LENGTH);
  if (description !== "") return firstSentence(description);
  for (const d of byRank(drafts, (o) => DESCRIPTION_RANK[o])) {
    const title = cleanText(d.draft.title ?? "");
    if (title !== "") return shorten(title, MAX_TITLE_LENGTH);
  }
  return displayId;
}

const earliest = (dates: readonly (Date | null)[]): Date | null =>
  dates.reduce<Date | null>((min, d) => (d !== null && (min === null || d < min) ? d : min), null);

const latest = (dates: readonly (Date | null)[]): Date | null =>
  dates.reduce<Date | null>((max, d) => (d !== null && (max === null || d > max) ? d : max), null);

function collectAffected(drafts: readonly SourcedAdvisoryDraft[]): AffectedEntry[] {
  const seen = new Set<string>();
  const out: AffectedEntry[] = [];
  for (const d of drafts) {
    for (const a of d.draft.affected) {
      const key = JSON.stringify([
        d.sourceId,
        a.identifier.kind,
        identifierKey(a.identifier),
        a.versions,
      ]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ sourceId: d.sourceId, identifier: a.identifier, versions: a.versions });
    }
  }
  return out;
}

const cweNumber = (cweId: string) => Number(cweId.slice(4));

function collectWeaknesses(drafts: readonly SourcedAdvisoryDraft[]): MergedWeakness[] {
  const byId = new Map<string, { sources: Set<string>; fromCisaAdp: boolean }>();
  for (const d of drafts) {
    for (const w of d.draft.weaknesses ?? []) {
      const entry = byId.get(w.cweId) ?? { sources: new Set<string>(), fromCisaAdp: false };
      entry.sources.add(d.sourceId);
      entry.fromCisaAdp ||= w.fromCisaAdp === true;
      byId.set(w.cweId, entry);
    }
  }
  return [...byId]
    .sort(([a], [b]) => cweNumber(a) - cweNumber(b))
    .map(([cweId, e]) => ({ cweId, sources: [...e.sources].sort(), fromCisaAdp: e.fromCisaAdp }));
}

/** CISA's SSVC from the CVE record; the lowest record ID wins if there are several. */
function chooseSsvc(drafts: readonly SourcedAdvisoryDraft[]): SsvcDecision | null {
  const withSsvc = drafts
    .filter((d) => d.origin === "cve-record" && d.draft.ssvc != null)
    .sort((a, b) => a.sourceRecordId - b.sourceRecordId);
  return withSsvc[0]?.draft.ssvc ?? null;
}

/** "Known" from any counted KEV record wins; else "Unknown" if one says so; else null. */
function knownRansomwareUse(kev: readonly SourcedAdvisoryDraft[]): boolean | null {
  const flags = kev.map((d) => d.draft.knownRansomwareUse ?? null).filter((f) => f !== null);
  return flags.length === 0 ? null : flags.includes(true);
}

export interface MergeOptions {
  /**
   * The CVEs of the latest CISA KEV catalog (`cveIdsInLatestKevCatalog`).
   * When given, an Advisory is Exploited only if its CVE is in it; a KEV
   * record of a CVE CISA has since removed no longer counts. Left out, any
   * KEV record counts.
   */
  readonly exploitedCveIds?: ReadonlySet<string>;
}

export function mergeDraftGroup(group: DraftGroup, options: MergeOptions = {}): MergedAdvisory {
  const { drafts } = group;
  const displayId = (primaryAlias(group.aliases) as Alias).id;
  const score = chooseScore(drafts);
  const description = chooseDescription(drafts);
  const cve = group.aliases.find((a) => a.kind === "CVE")?.id;
  const inLatestKev =
    options.exploitedCveIds === undefined ||
    (cve !== undefined && options.exploitedCveIds.has(cve));
  const kev = inLatestKev ? drafts.filter((d) => d.origin === "kev") : [];
  const references = mergeReferences(...drafts.map((d) => d.draft.references));
  return {
    displayId,
    aliases: group.aliases,
    title: chooseTitle(drafts, description, displayId),
    description,
    cvssScore: score === null ? null : Math.round(score.score * 10) / 10,
    cvssVersion: score?.version ?? null,
    cvssVector: score?.vector ?? null,
    severity: severityFromScore(score?.score),
    publishedAt: earliest(drafts.filter((d) => d.origin !== "kev").map((d) => d.draft.publishedAt)),
    modifiedAt: latest(drafts.map((d) => d.draft.modifiedAt)),
    firstSeenAt: earliest(drafts.map((d) => d.fetchedAt)) as Date,
    // A KEV record means Exploited while the CVE is in the latest catalog;
    // its date falls back to when we fetched it.
    exploitedAt: earliest(kev.map((d) => d.draft.exploitedAt ?? d.fetchedAt)),
    knownRansomwareUse: knownRansomwareUse(kev),
    weaknesses: collectWeaknesses(drafts),
    ssvc: chooseSsvc(drafts),
    // Only a web link counts: the page never shows any other scheme (ADR-0022).
    hasExploitReference: references.some(
      (r) => r.type === "exploit" && /^https?:\/\//i.test(r.url),
    ),
    affected: collectAffected(drafts),
    references,
    cveRecordReferences: [
      ...new Set(
        drafts
          .filter((d) => d.origin === "cve-record" || d.origin === "nvd")
          .flatMap((d) => d.draft.references.map((r) => r.url)),
      ),
    ],
    sourceRecordIds: drafts.map((d) => d.sourceRecordId),
    sourceIds: [...new Set(drafts.map((d) => d.sourceId))].sort(),
  };
}

export function mergeAdvisoryDrafts(
  drafts: readonly SourcedAdvisoryDraft[],
  options: MergeOptions = {},
): MergeResult {
  const { groups, conflicts } = groupDraftsByAlias(drafts);
  return { advisories: groups.map((g) => mergeDraftGroup(g, options)), conflicts };
}
