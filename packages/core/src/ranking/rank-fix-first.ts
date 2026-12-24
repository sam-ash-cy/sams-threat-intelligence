import { z } from "zod";
import type { Severity } from "../domain/advisory.ts";
import { matchKey } from "../matching/match-advisory-to-products.ts";
import type { SsvcExploitation } from "../merge/advisory-draft.ts";
import { OSV_SOURCE_ID } from "../sources/adapters/osv/osv-source.ts";

/**
 * "Fix this first" (ADR-0047): ranked tiers with the reasons shown, no hidden
 * score. Changing any rule here bumps `FIX_FIRST_METHOD`, and the SQL that
 * orders the list (`read-fix-first-list.ts`) must change with it.
 */
export const FIX_FIRST_METHOD = "fix-first-1";

/** EPSS at or above this is "Likely to be exploited": a starting value (ADR-0047). */
export const FIX_FIRST_EPSS_THRESHOLD = 0.1;

export const FIX_FIRST_TIER_LABELS = [
  "Exploited",
  "Exploitation reported",
  "Likely to be exploited",
  "Severe",
  "Other",
] as const;
export type FixFirstTier = 1 | 2 | 3 | 4 | 5;

/** The stored signals one Advisory is ranked by; null means no data, never zero. */
export interface FixFirstSignals {
  /** When CISA added it to the latest KEV catalog. */
  readonly exploitedAt: Date | null;
  readonly knownRansomwareUse: boolean | null;
  readonly ssvcExploitation: SsvcExploitation | null;
  readonly ssvcAssessedAt: Date | null;
  readonly epss: { readonly score: number; readonly scoreDate: string } | null;
  readonly hasExploitReference: boolean;
  readonly severity: Severity;
  readonly cvssScore: number | null;
  readonly cvssVector: string | null;
  readonly publishedAt: Date | null;
  /** The versions OSV says fix it: a reason shown, never a tier input (ADR-0047). */
  readonly osvFixedVersions?: readonly string[];
}

/** `AV:N` in a CVSS 2, 3 or 4 vector. */
export const hasNetworkAttackVector = (vector: string | null) =>
  vector !== null && /(^|\/)AV:N(\/|$)/.test(vector);

/** The tier of ADR-0047's table, 1 (Exploited) to 5 (Other). */
export function fixFirstTier(s: FixFirstSignals): FixFirstTier {
  if (s.exploitedAt !== null) return 1;
  if (s.ssvcExploitation === "active") return 2;
  if (
    (s.epss !== null && s.epss.score >= FIX_FIRST_EPSS_THRESHOLD) ||
    s.ssvcExploitation === "poc" ||
    s.hasExploitReference
  )
    return 3;
  if (
    s.cvssScore !== null &&
    (s.cvssScore >= 9 || (s.cvssScore >= 7 && hasNetworkAttackVector(s.cvssVector)))
  )
    return 4;
  return 5;
}

/** Highest first, a missing value last. */
const descMissingLast = (a: number | null | undefined, b: number | null | undefined) =>
  (b ?? Number.NEGATIVE_INFINITY) - (a ?? Number.NEGATIVE_INFINITY);

/** Tier, then EPSS, then CVSS, then newest; every missing value sorts last. */
export function compareFixFirst(a: FixFirstSignals, b: FixFirstSignals): number {
  return (
    fixFirstTier(a) - fixFirstTier(b) ||
    descMissingLast(a.epss?.score, b.epss?.score) ||
    descMissingLast(a.cvssScore, b.cvssScore) ||
    descMissingLast(a.publishedAt?.getTime(), b.publishedAt?.getTime())
  );
}

const osvAffectedSchema = z.looseObject({
  sourceId: z.string(),
  identifier: z.looseObject({
    kind: z.literal("package"),
    ecosystem: z.string(),
    name: z.string(),
  }),
  versions: z
    .looseObject({
      ranges: z
        .array(
          z.looseObject({
            type: z.string(),
            events: z.array(z.looseObject({ fixed: z.string().max(100).optional() })),
          }),
        )
        .nullish(),
    })
    .nullish(),
});

/**
 * The `fixed` versions in an Advisory's stored OSV ranges (ADR-0045), in the
 * order published, each once, for the packages in `packages` only (their
 * `matchKey`s): another package's or a distro's fix is not this Product's.
 * GIT ranges name commits, not versions, so they are left out, and so is any
 * entry not in OSV's shape.
 */
export function osvFixedVersions(affected: unknown, packages: ReadonlySet<string>): string[] {
  const fixed = new Set<string>();
  for (const entry of Array.isArray(affected) ? affected : []) {
    const parsed = osvAffectedSchema.safeParse(entry);
    if (!parsed.success || parsed.data.sourceId !== OSV_SOURCE_ID) continue;
    const a = parsed.data;
    if (!packages.has(matchKey(a.identifier))) continue;
    for (const range of a.versions?.ranges ?? []) {
      if (range.type === "GIT") continue;
      for (const event of range.events) if (event.fixed !== undefined) fixed.add(event.fixed);
    }
  }
  return [...fixed];
}

/** How many fixed versions a reason names before "and N more". */
const FIXED_VERSIONS_SHOWN = 3;

const day = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Two significant digits, so a tiny score never reads as 0.00, cut down rather
 * than rounded, so a score below the 0.1 threshold never reads as 0.1.
 */
export function epssForDisplay(score: number): number {
  if (score <= 0) return 0;
  const scale = 10 ** (1 - Math.floor(Math.log10(score)));
  // The tiny nudge stops float error turning 0.29 * 100 into 28.999...
  return Math.floor(score * scale * (1 + 1e-12)) / scale;
}
const SEVERITY_WORDS: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  unscored: "Unscored",
};

/**
 * Why it ranks where it does, in the words of ADR-0047, e.g. "Exploited
 * (KEV, 2026-11-03)", "EPSS 0.94 (2026-12-19)", "Critical 9.8", "Fixed in
 * 8.3.4 (OSV)". EPSS and CVSS are always named, so a missing one reads "no
 * EPSS score", never zero. A fix is named only when OSV states one: its
 * absence says nothing, since a vendor may still have one.
 */
export function fixFirstReasons(s: FixFirstSignals): string[] {
  const reasons: string[] = [];
  if (s.exploitedAt !== null) reasons.push(`Exploited (KEV, ${day(s.exploitedAt)})`);
  if (s.knownRansomwareUse === true) reasons.push("Known ransomware use (KEV)");
  if (s.ssvcExploitation === "active" || s.ssvcExploitation === "poc") {
    const what = s.ssvcExploitation === "active" ? "Exploitation reported" : "Proof of concept";
    const when = s.ssvcAssessedAt === null ? "" : `, ${day(s.ssvcAssessedAt)}`;
    reasons.push(`${what} (CISA SSVC${when})`);
  }
  if (s.hasExploitReference) reasons.push("Exploit link in references");
  reasons.push(
    s.epss === null
      ? "no EPSS score"
      : `EPSS ${epssForDisplay(s.epss.score)} (${s.epss.scoreDate})`,
  );
  if (s.cvssScore === null) reasons.push("no CVSS score");
  else {
    const network = hasNetworkAttackVector(s.cvssVector) ? ", network" : "";
    reasons.push(`${SEVERITY_WORDS[s.severity]} ${s.cvssScore.toFixed(1)}${network}`);
  }
  const fixed = s.osvFixedVersions ?? [];
  if (fixed.length > 0) {
    const more = fixed.length - FIXED_VERSIONS_SHOWN;
    const named = fixed.slice(0, FIXED_VERSIONS_SHOWN).join(", ");
    reasons.push(`Fixed in ${named}${more > 0 ? ` and ${more} more` : ""} (OSV)`);
  }
  return reasons;
}
