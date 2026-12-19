import { open, readdir, rm } from "node:fs/promises";

/**
 * PGlite is one process's private Postgres: two processes opening the same
 * data folder (`bun run dev` and `bun run sync` side by side) can corrupt it.
 *
 * Each process that opens the folder creates its own lock file named after its
 * PID, then looks for other processes' lock files. If another one belongs to a
 * live process, it removes its own and refuses. Files of processes that are
 * gone (a crash, `bun --watch` restarting) are removed. A process only ever
 * creates and removes files with its own PID in the name, or files of dead
 * processes, so no lock is ever checked by one process and replaced by
 * another in between. If two processes start at the same instant, both refuse,
 * which is safe.
 */

const LOCK_PATTERN = /^sti-process\.(\d+)\.lock$/;
const lockName = (pid: number) => `sti-process.${pid}.lock`;

export class PgliteDataDirInUseError extends Error {
  constructor(dataDir: string, pid: number) {
    super(
      `The PGlite database in ${dataDir} is open in another process (PID ${pid}). ` +
        "Stop that process first (for example `bun run dev`), or set DATABASE_URL to use a Postgres server, which allows several processes.",
    );
    this.name = "PgliteDataDirInUseError";
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists but belongs to someone else, so it is running.
    return (error as { code?: string }).code === "EPERM";
  }
}

/** Claims `dataDir` for this process. Call the returned function to release it. */
export async function claimPgliteDataDir(dataDir: string): Promise<() => Promise<void>> {
  const ownPath = `${dataDir}/${lockName(process.pid)}`;
  // "wx" fails if this process already holds the folder.
  try {
    const file = await open(ownPath, "wx");
    await file.close();
  } catch (error) {
    if ((error as { code?: string }).code === "EEXIST") {
      throw new PgliteDataDirInUseError(dataDir, process.pid);
    }
    throw error;
  }
  const release = () => rm(ownPath, { force: true });

  for (const name of await readdir(dataDir)) {
    const pid = Number(LOCK_PATTERN.exec(name)?.[1]);
    if (!Number.isInteger(pid) || pid === process.pid) continue;
    if (isRunning(pid)) {
      await release();
      throw new PgliteDataDirInUseError(dataDir, pid);
    }
    await rm(`${dataDir}/${name}`, { force: true });
  }
  return release;
}
