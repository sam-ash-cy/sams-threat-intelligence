import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const OLD = "sams-threat-intelligence_postgres-data";
const NEW = "sams-threat-intelligence_postgres-19-data";

/** Runs the check with a stand-in `docker` that lists these volumes. */
function exitCode(volumes: string[], dockerExit = 0): number | null {
  const folder = mkdtempSync(join(tmpdir(), "sti-volume-check-"));
  try {
    const docker = join(folder, "docker");
    writeFileSync(docker, `#!/bin/sh\nprintf '%s\\n' ${volumes.join(" ")}\nexit ${dockerExit}\n`);
    chmodSync(docker, 0o755);
    return Bun.spawnSync(["sh", join(import.meta.dir, "check-database-volume.sh")], {
      env: { PATH: `${folder}:${process.env["PATH"]}` },
    }).exitCode;
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("stops while the Postgres 17 data has not been moved", () => {
  expect(exitCode([OLD])).toBe(1);
  expect(exitCode([OLD, `other_${NEW}`])).toBe(1);
});

test("starts on a new machine, and once the Postgres 19 volume exists", () => {
  expect(exitCode([])).toBe(0);
  expect(exitCode([`other-${OLD}`])).toBe(0);
  expect(exitCode([OLD, NEW])).toBe(0);
});

test("stops when Docker cannot list the volumes", () => {
  expect(exitCode([], 1)).not.toBe(0);
});
