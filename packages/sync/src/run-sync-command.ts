import type { Source } from "@sti/core";
import type { SyncOutcome, SyncRunner } from "./create-sync-runner.ts";

/**
 * `bun run sync [sourceId]`: runs every registered Source, or just one, once,
 * and prints how each went. An ID ending in `*` selects every Source it
 * starts, so `bun run sync 'feed:*'` runs every feed. Then, if given
 * `rebuildAdvisories`, merges and matches what was stored (ADR-0026).
 * Returns the process exit code: 0 when every Sync succeeded or was skipped,
 * 1 when any failed or the rebuild failed, 2 for an unknown Source ID.
 */
export async function runSyncCommand(input: {
  readonly args: readonly string[];
  readonly sources: readonly Source[];
  readonly runner: SyncRunner;
  readonly print: (line: string) => void;
  /** Runs after the Syncs; returns a line to print, or undefined when there was nothing to do. */
  readonly rebuildAdvisories?: (outcomes: readonly SyncOutcome[]) => Promise<string | undefined>;
  /** Aborted on Ctrl-C or SIGTERM: each Sync stops and frees its Source's lease. */
  readonly signal?: AbortSignal;
}): Promise<number> {
  const { args, sources, runner, print } = input;
  const wanted = args[0];
  const selected =
    wanted === undefined ? sources : sources.filter((s) => sourceIdMatches(s.id, wanted));
  if (wanted !== undefined && selected.length === 0) {
    const known = sources.length === 0 ? "none yet" : sources.map((s) => s.id).join(", ");
    print(`Unknown Source "${wanted}". Known Sources: ${known}`);
    return 2;
  }
  if (selected.length === 0) {
    print("No Sources are registered yet, so there is nothing to sync.");
    return 0;
  }
  // A function, so TypeScript does not keep its first answer: the signal can fire meanwhile.
  const stopped = () => input.signal?.aborted === true;
  if (stopped()) {
    print("Stopped before any Sync started.");
    return 1;
  }
  const outcomes = await runner.runSources(
    selected,
    input.signal === undefined ? {} : { signal: input.signal },
  );
  for (const outcome of outcomes) print(describeSyncOutcome(outcome));
  if (stopped()) {
    print("Stopped before rebuilding Advisories: the next run merges what was stored.");
    return 1;
  }
  let rebuildFailed = false;
  if (input.rebuildAdvisories !== undefined) {
    try {
      const line = await input.rebuildAdvisories(outcomes);
      if (line !== undefined) print(line);
    } catch (error) {
      // The error name only: a database error could quote record text (ADR-0022).
      print(`Rebuilding Advisories FAILED (${(error as Error).name})`);
      rebuildFailed = true;
    }
  }
  return rebuildFailed || outcomes.some((o) => o.result === "failed") ? 1 : 0;
}

function sourceIdMatches(id: string, wanted: string): boolean {
  return wanted.endsWith("*") ? id.startsWith(wanted.slice(0, -1)) : id === wanted;
}

export function describeSyncOutcome(outcome: SyncOutcome): string {
  switch (outcome.result) {
    case "succeeded": {
      const r = outcome.records;
      return `${outcome.sourceId}: ok, ${r.inserted} new, ${r.updated} changed, ${r.unchanged} unchanged`;
    }
    case "failed":
      return `${outcome.sourceId}: FAILED, ${outcome.error}`;
    case "needs-key":
      return `${outcome.sourceId}: skipped, needs an API key`;
    case "already-running":
      return `${outcome.sourceId}: skipped, already being synced`;
    case "not-started":
      return `${outcome.sourceId}: not started, the run was stopped`;
  }
}
