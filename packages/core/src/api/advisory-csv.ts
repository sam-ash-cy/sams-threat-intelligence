import { utcDay } from "../domain/dates-and-times.ts";
import type { AdvisoryListItem } from "./advisory-api.ts";
import type { FixFirstItem } from "./fix-first-api.ts";

/** `GET /api/advisories.csv` stops after this many rows, so one request cannot read the whole database. */
export const ADVISORY_CSV_MAX_ROWS = 5_000;

/**
 * One CSV cell. A cell that a spreadsheet would read as a formula gets a leading
 * apostrophe, since titles and product names come from outside sources.
 */
function cell(value: string): string {
  // Spreadsheets also skip leading spaces and read the full-width signs as formulas.
  const safe = /^[\s\u3000]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/.test(value)
    ? `'${value}`
    : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Rows as CSV text, the first row the header. */
export const csvText = (rows: readonly (readonly string[])[]) =>
  `${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

const day = (date: Date | null) => (date ? utcDay(date) : "");

/** The cells under "CVSS", "Products" and "Exploited", which both lists have. */
const cvssProductsExploited = (a: AdvisoryListItem | FixFirstItem) => [
  a.cvssScore === null ? "" : String(a.cvssScore),
  a.products.map((p) => p.name).join("; "),
  day(a.exploitedAt),
];

/** The Advisories as CSV text, one row each, with a header row. */
export function advisoriesToCsv(items: readonly AdvisoryListItem[]): string {
  return csvText([
    ["ID", "Title", "Severity", "CVSS", "Products", "Exploited", "Fix stated", "Published"],
    ...items.map((a) => [
      a.id,
      a.title,
      a.severity,
      ...cvssProductsExploited(a),
      a.fixStated ? "yes" : "no",
      day(a.publishedAt),
    ]),
  ]);
}

/** A Fix this first list as CSV text, in its order, with each item's tier and reasons. */
export function fixFirstToCsv(items: readonly FixFirstItem[]): string {
  return csvText([
    ["Rank", "Tier", "ID", "Title", "Severity", "CVSS", "Products", "Exploited", "Why"],
    ...items.map((a, i) => [
      String(i + 1),
      a.tierLabel,
      a.id,
      a.title,
      a.severity,
      ...cvssProductsExploited(a),
      a.reasons.join("; "),
    ]),
  ]);
}
