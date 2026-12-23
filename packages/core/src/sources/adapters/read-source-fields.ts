/** Small readers for fields many Sources share: dates, English text, CVE IDs. */

/**
 * Reads a date as a Source writes it. NVD and Wordfence write UTC times with
 * no zone (`2026-12-09T14:05:09.000`, `2026-12-09 14:05:09`); those are read
 * as UTC. Missing or unreadable dates give null.
 */
export function parseSourceDate(value: string | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const text = value.trim().replace(" ", "T");
  const hasZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(text);
  const iso = hasZone || text.length === 10 ? text : `${text}Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** The first English entry of a CVE or NVD `descriptions` list. */
export function englishText(
  list: readonly { readonly lang: string; readonly value: string }[] | undefined,
): string | null {
  return list?.find((d) => d.lang.toLowerCase().startsWith("en"))?.value ?? null;
}

/** A CVE ID, such as `CVE-2024-4577`. Sources that key by CVE are checked against it. */
export const CVE_ID_PATTERN = /^CVE-\d{4}-\d{4,}$/;

/**
 * The CWE IDs among a Source's weakness values, each once, in canonical case
 * (`cwe-79` becomes `CWE-79`). Anything else, NVD's `NVD-CWE-Other` and
 * `NVD-CWE-noinfo` included, is dropped (ADR-0044).
 */
export function cweIdsIn(values: readonly (string | null | undefined)[]): string[] {
  const ids = values
    .map((v) => v?.trim().toUpperCase() ?? "")
    .filter((v) => /^CWE-\d{1,7}$/.test(v));
  return [...new Set(ids)];
}
