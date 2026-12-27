import type { AdvisorySummary, CvssVersion } from "@sti/core";
import { advisories } from "../schema.ts";

/** A stored CVSS score as a number: Postgres gives a `numeric` as text. */
export const readCvssScore = (stored: string | null) => (stored === null ? null : Number(stored));

/** The columns every list of Advisories shows: select these, then map each row with `advisorySummaryOf`. */
export const advisorySummaryColumns = {
  id: advisories.id,
  displayId: advisories.displayId,
  title: advisories.title,
  severity: advisories.severity,
  cvssScore: advisories.cvssScore,
  cvssVersion: advisories.cvssVersion,
  publishedAt: advisories.publishedAt,
  exploitedAt: advisories.exploitedAt,
};

type SummaryRow = Pick<typeof advisories.$inferSelect, keyof typeof advisorySummaryColumns>;

export const advisorySummaryOf = (
  row: SummaryRow,
  products: AdvisorySummary["products"] = [],
): AdvisorySummary => ({
  id: row.displayId,
  title: row.title,
  severity: row.severity,
  cvssScore: readCvssScore(row.cvssScore),
  cvssVersion: row.cvssVersion as CvssVersion | null,
  publishedAt: row.publishedAt,
  exploitedAt: row.exploitedAt,
  products,
});
