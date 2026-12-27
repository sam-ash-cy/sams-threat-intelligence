import { join } from "node:path";

/**
 * Runs one of these shell scripts with a stand-in `docker` that prints these words and exits
 * with this code. The stand-in is a file in the repository, not one written per test: macOS
 * scans a new program the first time it runs, which takes seconds on a busy Mac.
 */
export function runWithStandInDocker(
  script: string,
  { args = [], prints = [], exit = 0 }: { args?: string[]; prints?: string[]; exit?: number },
) {
  return Bun.spawnSync(["sh", join(import.meta.dir, script), ...args], {
    env: {
      PATH: `${join(import.meta.dir, "stand-in-docker")}:${process.env["PATH"]}`,
      STAND_IN_PRINTS: prints.join(" "),
      STAND_IN_EXIT: String(exit),
    },
  });
}
