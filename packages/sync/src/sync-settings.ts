import { DEFAULT_RETRY_POLICY, type RetryPolicy } from "@sti/core";

/**
 * Limits the runner applies to every Source request (ADR-0008, ADR-0022).
 * Tests shrink them; nothing else should need to.
 */
export interface SyncSettings {
  /** Whole request, redirects and body included. */
  readonly timeoutMs: number;
  readonly maxBodyBytes: number;
  readonly maxRedirects: number;
  /** A generic client name: never a person's name or email address. */
  readonly userAgent: string;
  /** How long a run holds a Source's lease before another run may take over. */
  readonly leaseMs: number;
  /** Source Records stored per database statement. */
  readonly batchSize: number;
  readonly retry: RetryPolicy;
  /** Sources `runSources` syncs at once; Sources sharing a host never overlap. */
  readonly concurrency: number;
  /** How often a running Sync logs its progress, at most. */
  readonly progressEveryMs: number;
}

export const SYNC_USER_AGENT = "sti-sync/0.1 (vulnerability dashboard; automated)";

export const DEFAULT_SYNC_SETTINGS: SyncSettings = {
  timeoutMs: 30_000,
  // OSV returned 586 KB for Laravel's whole history (ADR-0008); leave headroom.
  maxBodyBytes: 20 * 1024 * 1024,
  maxRedirects: 3,
  userAgent: SYNC_USER_AGENT,
  leaseMs: 15 * 60_000,
  batchSize: 200,
  retry: DEFAULT_RETRY_POLICY,
  // Most of a Sync is waiting on the network; 4 overlaps that without crowding the database.
  concurrency: 4,
  progressEveryMs: 30_000,
};
