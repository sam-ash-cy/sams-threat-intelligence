import { osvEcosystemName } from "../sources/adapters/osv/osv-source.ts";
import { type AdvisoryFilter, advisoryFilterSchema } from "./advisory-filter.ts";

/** The search box's field names (ADR-0048), each an ADR-0041 filter field. */
const FIELDS: Record<string, keyof AdvisoryFilter> = {
  cwe: "cwe",
  capec: "capec",
  severity: "severity",
  kev: "exploited",
  exploited: "exploited",
  ransomware: "ransomwareUse",
  ransomwareuse: "ransomwareUse",
  epss: "epssAtLeast",
  epssatleast: "epssAtLeast",
  attackvector: "attackVector",
  av: "attackVector",
  exploit: "exploitReference",
  exploitreference: "exploitReference",
  malicious: "maliciousPackage",
  maliciouspackage: "maliciousPackage",
  ecosystem: "ecosystem",
  published: "publishedWithinDays",
  publishedwithindays: "publishedWithinDays",
};

const NUMBER_LISTS = new Set<keyof AdvisoryFilter>(["cwe", "capec"]);
const WORD_LISTS = new Set<keyof AdvisoryFilter>(["severity", "attackVector"]);
const ONLY_TRUE = new Set<keyof AdvisoryFilter>([
  "exploited",
  "ransomwareUse",
  "exploitReference",
  "maliciousPackage",
]);

/** `cwe:89`, `epss>0.5`, `epss>=0.5`; a bare `CWE-89` is `cwe:89`. */
const FIELD_TOKEN = /^([a-z]+)(:|>=|>)(.+)$/i;
const CWE_ID = /^cwe-(\d+)$/i;

/** One token's value as the filter field wants it, or undefined when it is not one. */
function readValue(field: keyof AdvisoryFilter, operator: string, raw: string): unknown {
  if (field === "epssAtLeast") return Number(raw);
  if (operator !== ":") return undefined;
  if (ONLY_TRUE.has(field)) return raw.toLowerCase() === "true" ? true : undefined;
  if (field === "publishedWithinDays") return Number(raw.replace(/d$/i, ""));
  const values = raw.split(",");
  if (NUMBER_LISTS.has(field)) return values.map((v) => Number(v.replace(/^[a-z]+-/i, "")));
  if (WORD_LISTS.has(field)) return values.map((v) => v.toLowerCase());
  // `pypi` is OSV's `PyPI`: the filter keeps OSV's own spelling.
  return values.map((v) => osvEcosystemName(v) ?? v);
}

/**
 * Splits a search into its words and its field filters (ADR-0048), parsed
 * into the closed filter of ADR-0041 so search and Categories compile the
 * same way. A token with an unknown field or a value the filter refuses
 * stays a plain word, never an error. List fields given twice add up.
 */
export function parseSearchQuery(q: string): { text: string; filter: AdvisoryFilter | null } {
  const words: string[] = [];
  let filter: Record<string, unknown> = {};
  for (const token of q.split(/\s+/).filter(Boolean)) {
    const cwe = CWE_ID.exec(token);
    const match = cwe ? ["", "cwe", ":", cwe[1] ?? ""] : FIELD_TOKEN.exec(token);
    const field = match ? FIELDS[(match[1] ?? "").toLowerCase()] : undefined;
    const value =
      match && field !== undefined ? readValue(field, match[2] ?? "", match[3] ?? "") : undefined;
    if (field === undefined || value === undefined) {
      words.push(token);
      continue;
    }
    const before = filter[field];
    const next = {
      ...filter,
      [field]: Array.isArray(before) && Array.isArray(value) ? [...before, ...value] : value,
    };
    if (advisoryFilterSchema.safeParse(next).success) filter = next;
    else words.push(token);
  }
  return {
    text: words.join(" "),
    filter: Object.keys(filter).length === 0 ? null : advisoryFilterSchema.parse(filter),
  };
}
