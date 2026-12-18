/** The kind of access a Source uses, in order of preference (ADR-0006). */
export const ROUTES = ["aggregator", "feed", "keyed", "scrape"] as const;
export type Route = (typeof ROUTES)[number];

export type KeyRequirement = "none" | "optional" | "required";

/** One item exactly as a Source returned it, before merging (ADR-0007, ADR-0013). */
export interface SourceRecordDraft {
  readonly sourceId: string;
  /** The Source's own ID for the item, stable across Syncs. */
  readonly externalId: string;
  /** The raw payload, stored untouched as JSONB. */
  readonly payload: unknown;
  readonly modifiedAt: Date | null;
}

/** Which Sources can currently report on a Product (CONTEXT.md). */
export type CoverageStatus = "working" | "failing" | "needs-key";

export interface Coverage {
  readonly sourceId: string;
  readonly status: CoverageStatus;
  readonly lastSyncedAt: Date | null;
}

/** A Product is covered when at least one of its Sources works. */
export function isCovered(coverage: readonly Coverage[]): boolean {
  return coverage.some((c) => c.status === "working");
}
