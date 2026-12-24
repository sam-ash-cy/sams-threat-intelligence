/** The kind of access a Source uses, in order of preference (ADR-0006); `dataset` downloads a whole reference dataset (ADR-0052). */
export const ROUTES = ["aggregator", "feed", "keyed", "scrape", "dataset"] as const;
export type Route = (typeof ROUTES)[number];

/** One item exactly as a Source returned it, before merging (ADR-0007, ADR-0013). */
export interface SourceRecordDraft {
  readonly sourceId: string;
  /** The Source's own ID for the item, stable across Syncs. */
  readonly externalId: string;
  /** The raw payload, stored untouched as JSONB. */
  readonly payload: unknown;
  readonly modifiedAt: Date | null;
}

/**
 * Something a Sync left out, stored so it can be found and reloaded later:
 * a whole or partial day not read (`gap`), or one record not stored
 * (`skipped-record`). Only an ID and a short reason the adapter chose, never
 * record text (ADR-0022).
 */
export const SOURCE_SKIP_KINDS = ["gap", "skipped-record"] as const;
export type SourceSkipKind = (typeof SOURCE_SKIP_KINDS)[number];

export interface SourceSkip {
  readonly kind: SourceSkipKind;
  /** What was left out: a day (`2026-12-18`) for a gap, the Source's ID for a record. */
  readonly key: string;
  /** Why, in a few words, such as `too-large` or `not-published`. */
  readonly reason: string;
}

/** Which Sources can currently report on a Product (CONTEXT.md). */
export const COVERAGE_STATUSES = ["working", "failing", "needs-key"] as const;
export type CoverageStatus = (typeof COVERAGE_STATUSES)[number];

/** Whether a Source needs an API key (ADR-0010). */
export const KEY_REQUIREMENTS = ["none", "optional", "required"] as const;
export type KeyRequirement = (typeof KEY_REQUIREMENTS)[number];

export interface Coverage {
  readonly sourceId: string;
  readonly status: CoverageStatus;
  readonly lastSyncedAt: Date | null;
}

/** A Product is covered when at least one of its Sources works. */
export function isCovered(coverage: readonly Coverage[]): boolean {
  return coverage.some((c) => c.status === "working");
}
