import { expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Runs the backup with a stand-in `docker` that writes half a dump, then exits with this code. */
function backUp(dockerExit: number) {
  const folder = mkdtempSync(join(tmpdir(), "sti-back-up-"));
  try {
    const docker = join(folder, "docker");
    writeFileSync(docker, `#!/bin/sh\necho dump\nexit ${dockerExit}\n`);
    chmodSync(docker, 0o755);
    const backups = join(folder, "backups");
    mkdirSync(backups);
    // Another run's file, which this run must leave alone.
    writeFileSync(join(backups, "other.dump.partial"), "");
    const run = Bun.spawnSync(["sh", join(import.meta.dir, "back-up-database.sh"), backups], {
      env: { PATH: `${folder}:${process.env["PATH"]}` },
    });
    return {
      exitCode: run.exitCode,
      log: run.stderr.toString(),
      files: readdirSync(backups).filter((f) => f !== "other.dump.partial"),
      keptOther: readdirSync(backups).includes("other.dump.partial"),
    };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("a failed dump leaves no half-written file, and still says it failed", () => {
  const run = backUp(3);
  expect(run.files).toEqual([]);
  expect(run.keptOther).toBe(true);
  expect(run.exitCode).toBe(3);
  expect(run.log).toContain("FAILED (exit 3)");
});

test("a good dump is kept under its final name", () => {
  const run = backUp(0);
  expect(run.exitCode).toBe(0);
  expect(run.files).toHaveLength(1);
  expect(run.files[0]).toMatch(/^sti-.*Z\.dump$/);
});
