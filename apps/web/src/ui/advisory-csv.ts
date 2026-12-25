import type { AdvisoryListItem } from "@sti/core";

const HEADER = [
  "ID",
  "Title",
  "Severity",
  "CVSS",
  "Products",
  "Exploited",
  "Fix stated",
  "Published",
];

/**
 * One CSV cell. A cell that a spreadsheet would read as a formula gets a leading
 * apostrophe, since titles and product names come from outside sources.
 */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The Advisories as CSV text, one row each, with a header row. */
export function advisoriesToCsv(items: readonly AdvisoryListItem[]): string {
  const rows = items.map((a) => [
    a.id,
    a.title,
    a.severity,
    a.cvssScore === null ? "" : String(a.cvssScore),
    a.products.map((p) => p.name).join("; "),
    a.exploitedAt ? a.exploitedAt.toISOString().slice(0, 10) : "",
    a.fixStated ? "yes" : "no",
    a.publishedAt ? a.publishedAt.toISOString().slice(0, 10) : "",
  ]);
  return `${[HEADER, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** Saves `text` as a file through the browser's own download. */
export function downloadText(fileName: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
