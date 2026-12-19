import type { MatchTier } from "./identifier.ts";

/** Severity labels from the standard CVSS bands (ADR-0007). */
export const SEVERITIES = ["critical", "high", "medium", "low", "unscored"] as const;
export type Severity = (typeof SEVERITIES)[number];

export function severityFromScore(score: number | null | undefined): Severity {
  if (score === null || score === undefined || Number.isNaN(score)) return "unscored";
  if (score < 0 || score > 10) throw new RangeError(`CVSS score out of range: ${score}`);
  if (score >= 9) return "critical";
  if (score >= 7) return "high";
  if (score >= 4) return "medium";
  return "low";
}

export type AliasKind = "CVE" | "GHSA" | "PKSA" | "OTHER";

/** One of the IDs an Advisory is known by (CVE, GHSA, PKSA, ...). */
export interface Alias {
  readonly id: string;
  readonly kind: AliasKind;
}

const CVE = /^CVE-\d{4}-\d{4,}$/i;
const GHSA = /^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/i;
const PKSA = /^PKSA(-[0-9a-z]{4}){3}$/i;

/** Recognises an Alias and puts it in its canonical case. Unknown IDs are kept as given. */
export function parseAlias(raw: string): Alias {
  const id = raw.trim();
  if (CVE.test(id)) return { id: id.toUpperCase(), kind: "CVE" };
  if (GHSA.test(id)) return { id: `GHSA${id.slice(4).toLowerCase()}`, kind: "GHSA" };
  if (PKSA.test(id)) return { id: `PKSA${id.slice(4).toLowerCase()}`, kind: "PKSA" };
  return { id, kind: "OTHER" };
}

/** The ID an Advisory is displayed under: its CVE when it has one (ADR-0007). */
export function primaryAlias(aliases: readonly Alias[]): Alias | undefined {
  return (
    aliases.find((a) => a.kind === "CVE") ?? aliases.find((a) => a.kind === "GHSA") ?? aliases[0]
  );
}

/** One vulnerability, merged from every Source Record that describes it (ADR-0007). */
export interface Advisory {
  readonly aliases: readonly Alias[];
  readonly title: string;
  readonly description: string;
  readonly cvssScore: number | null;
  readonly cvssVersion: string | null;
  readonly severity: Severity;
  readonly publishedAt: Date | null;
  readonly modifiedAt: Date | null;
  readonly firstSeenAt: Date;
  /** When CISA KEV added it; set only from KEV (ADR-0007). */
  readonly exploitedAt: Date | null;
  /** Affected version ranges exactly as the Sources published them (ADR-0011). */
  readonly affected: unknown;
}

/** The link between an Advisory and a Product it affects (ADR-0005). */
export interface Match {
  readonly productSlug: string;
  readonly tier: MatchTier;
}

/** A post from a vendor or project feed. Never has a severity (ADR-0012). */
export interface Bulletin {
  readonly productSlug: string;
  readonly sourceId: string;
  readonly externalId: string;
  readonly title: string;
  readonly url: string;
  readonly publishedAt: Date | null;
  readonly summary: string;
}
