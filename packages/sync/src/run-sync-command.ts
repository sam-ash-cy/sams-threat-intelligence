import type { Source } from "@sti/core";
import type { SyncOutcome, SyncRunner } from "./create-sync-runner.ts";

/**
 * `bun run sync [sourceId]`: runs every registered Source, or just one, once,
 * and prints how each went. An ID ending in `*` selects every Source it
 * starts, so `bun run sync 'feed:*'` runs every feed. Returns the process exit code: 0 when every Sync
 * succeeded or was skipped, 1 when any failed, 2 for an unknown Source ID.
 */
export async function runSyncCommand(input: {
  readonly args: readonly string[];
  readonly sources: readonly Source[];
  readonly runner: SyncRunner;
  readonly print: (line: string) => void;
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
  const outcomes = await runner.runSources(selected);
  for (const outcome of outcomes) print(describeSyncOutcome(outcome));
  return outcomes.some((o) => o.result === "failed") ? 1 : 0;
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
  }
}
