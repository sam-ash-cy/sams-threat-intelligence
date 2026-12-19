import { open, readFile, rm } from "node:fs/promises";

/**
 * PGlite is one process's private Postgres: two processes opening the same
 * data folder (`bun run dev` and `bun run sync` side by side) can corrupt it.
 * So the first process writes its PID to a lock file in the folder, and any
 * other process refuses to open it while that PID is alive. A lock left by a
 * process that died (a crash, `bun --watch` restarting) is taken over.
 */

const LOCK_FILE = "sti-process.lock";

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
  const path = `${dataDir}/${LOCK_FILE}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const file = await open(path, "wx");
      await file.writeFile(String(process.pid));
      await file.close();
      return async () => {
        // Only remove our own lock.
        const owner = await readFile(path, "utf8").catch(() => "");
        if (owner === String(process.pid)) await rm(path, { force: true });
      };
    } catch (error) {
      if ((error as { code?: string }).code !== "EEXIST") throw error;
    }
    const pid = Number(await readFile(path, "utf8").catch(() => ""));
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid && isRunning(pid)) {
      throw new PgliteDataDirInUseError(dataDir, pid);
    }
    if (pid === process.pid) {
      throw new PgliteDataDirInUseError(dataDir, pid);
    }
    // A stale lock from a process that is gone.
    await rm(path, { force: true });
  }
  throw new Error(`Could not claim the PGlite database in ${dataDir}`);
}
