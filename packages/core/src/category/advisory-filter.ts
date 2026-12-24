import { z } from "zod";
import { osvEcosystemName } from "../sources/adapters/osv/osv-source.ts";

/**
 * The saved filter of an `advisory-filter` Category (ADR-0041): a closed
 * schema, never SQL. Each key is one clause and every clause must hold; a
 * list clause passes when any of its values matches. The one compiler in
 * `packages/db` (`advisoryFilterCondition`) turns it into a bound query.
 *
 * `zeroDay` passes the Advisories the Admin labelled "exploited before a
 * fix", each with its proof (ADR-0047). A new field is a code change with a test.
 */

export const ADVISORY_FILTER_SEVERITIES = ["critical", "high", "medium", "low"] as const;
export const ATTACK_VECTORS = ["network", "adjacent", "local", "physical"] as const;

/** At most this many clauses, and this many values over all of them (ADR-0041). */
export const MAX_FILTER_CLAUSES = 8;
export const MAX_FILTER_VALUES = 50;

const catalogueNumber = z.number().int().min(1).max(9_999_999);
const list = <T extends z.ZodType>(item: T) => z.array(item).min(1).max(MAX_FILTER_VALUES);
const onlyTrue = z.literal(true);

/** OSV's own spelling of an ecosystem, with no `:suffix`, so it equals what the readers store. */
export const osvEcosystemNameSchema = z
  .string()
  .max(40)
  .refine((name) => !name.includes(":") && osvEcosystemName(name) === name, {
    message: "not an OSV ecosystem name",
  });

export const advisoryFilterSchema = z
  .strictObject({
    cwe: list(catalogueNumber).optional(),
    capec: list(catalogueNumber).optional(),
    severity: list(z.enum(ADVISORY_FILTER_SEVERITIES)).optional(),
    exploited: onlyTrue.optional(),
    ransomwareUse: onlyTrue.optional(),
    epssAtLeast: z.number().min(0).max(1).optional(),
    attackVector: list(z.enum(ATTACK_VECTORS)).optional(),
    exploitReference: onlyTrue.optional(),
    maliciousPackage: onlyTrue.optional(),
    zeroDay: onlyTrue.optional(),
    ecosystem: list(osvEcosystemNameSchema).optional(),
    publishedWithinDays: z.number().int().min(1).max(3650).optional(),
  })
  .superRefine((filter, ctx) => {
    const clauses = Object.values(filter).filter((v) => v !== undefined);
    if (clauses.length === 0)
      ctx.addIssue({ code: "custom", message: "needs at least one clause" });
    if (clauses.length > MAX_FILTER_CLAUSES) {
      ctx.addIssue({ code: "custom", message: `at most ${MAX_FILTER_CLAUSES} clauses` });
    }
    const values = clauses.reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 1), 0);
    if (values > MAX_FILTER_VALUES) {
      ctx.addIssue({ code: "custom", message: `at most ${MAX_FILTER_VALUES} values` });
    }
  });

export type AdvisoryFilter = z.output<typeof advisoryFilterSchema>;

/** "a, b or c". */
function either(values: readonly (string | number)[]): string {
  const words = values.map(String);
  return words.length <= 1
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;
}

/**
 * The rule in words, for the Category page (ADR-0041): what it checks and no
 * more, e.g. "CWE-94, 77, 78 or 502, reachable over the network".
 */
export function describeAdvisoryFilter(filter: AdvisoryFilter): string {
  const parts: string[] = [];
  if (filter.cwe) parts.push(`CWE-${either(filter.cwe)}`);
  if (filter.capec) parts.push(`a CWE of CAPEC-${either(filter.capec)}`);
  if (filter.severity) parts.push(`${either(filter.severity)} severity`);
  if (filter.exploited) parts.push("Known Exploited (CISA KEV)");
  if (filter.ransomwareUse) parts.push("known ransomware use (CISA KEV)");
  if (filter.epssAtLeast !== undefined)
    parts.push(`an EPSS score of at least ${filter.epssAtLeast}`);
  if (filter.attackVector) {
    parts.push(
      filter.attackVector.length === 1 && filter.attackVector[0] === "network"
        ? "reachable over the network"
        : `a ${either(filter.attackVector)} attack vector`,
    );
  }
  if (filter.exploitReference) parts.push("a reference typed Exploit");
  if (filter.maliciousPackage) parts.push("a malicious package report (OSV MAL-)");
  if (filter.zeroDay) {
    parts.push("exploited before a fix was out, as the vendor or CISA stated, labelled by hand");
  }
  if (filter.ecosystem) parts.push(`a package in ${either(filter.ecosystem)}`);
  if (filter.publishedWithinDays !== undefined) {
    parts.push(
      `published in the last ${filter.publishedWithinDays} day${filter.publishedWithinDays === 1 ? "" : "s"}`,
    );
  }
  return parts.join(", ");
}
